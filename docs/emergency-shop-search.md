# Emergency repair shop search API

`GET /api/shops/emergency` returns the repair shops a customer can send an urgent request to. It is public: no login is needed.

## Which shops are returned

A shop is returned only when both of these are true in the database:

- `shop_registrations.status = 'approved'`. Pending and rejected shops are excluded.
- `shop_registrations.supports_emergency = TRUE`. Shops that don't offer emergency services are excluded.
- The owner's account is active. While an administrator has deactivated the owner, the shop is hidden here, as in every other public listing.

`supports_emergency` is a `BOOLEAN NOT NULL DEFAULT FALSE` column created by migration `002_application_tables.sql`, so a shop is never treated as an emergency shop unless its owner opted in. Owners set it when they register, or later on `/owner/emergency-requests` through `PATCH /api/shops/owner/emergency-service`.

## Query parameters

All parameters are optional.

| Parameter | Example | Rule |
| --- | --- | --- |
| `location` | `Toul Kork` | Matches the shop address, ignoring case. Each word must appear somewhere in the address, so `Toul Kork Phnom Penh` finds `Street 516, Toul Kork, Phnom Penh`. Up to 120 characters and 8 words. `%` and `_` are treated as plain text. |
| `category` | `air-conditioner` or `Air Conditioner` | A supported category, given as its slug or its name (ignoring case). |
| `page` | `1` | A whole number of 1 or more. The default is 1. |
| `limit` | `12` | Shops per page, from 1 to 100. The default is 12. |

Filters combine. For example, `?location=Toul%20Kork&category=air-conditioner` returns approved, emergency-enabled air conditioner shops in Toul Kork. Results are sorted by shop name, then by ID, so pages don't overlap.

## Response

```json
{
  "data": [
    {
      "id": "4",
      "name": "Spark Electric 24/7",
      "description": "Wiring faults and breaker repairs.",
      "location": "Street 516, Toul Kork, Phnom Penh",
      "address": "Street 516, Toul Kork, Phnom Penh",
      "phone": "012 345 678",
      "email": "help@spark.example",
      "operatingHours": "Every day 7:00-22:00",
      "serviceType": "Home visit",
      "supportsEmergency": true,
      "category": "Electrical",
      "categories": [{ "slug": "electrical", "name": "Electrical" }]
    }
  ],
  "filters": { "location": "Toul Kork", "category": null },
  "pagination": { "page": 1, "limit": 12, "total": 1, "totalPages": 1 }
}
```

Each shop carries its name, its location (`location` and `address`), its contact information (`phone` and `email`) and its supported services (`category`, `categories` and `serviceType`). The fields are the same as in `GET /api/shops`.

## Empty results and errors

- **No matching shops:** the status is still `200`, with `"data": []`, `total: 0` and a `message` such as "No approved repair shops offering emergency services match your search. Try a different location or category, or submit a regular repair request." A page past the last one also returns an empty `data` list, but without the message.
- **Invalid parameters:** `400` in the standard error format, for example `{ "message": "Validation failed.", "code": "VALIDATION_ERROR", "errors": { "location": "Location must be 120 characters or fewer." } }`. A parameter given twice is also rejected.
- **Database error:** `500` with a generic message. No internal details are returned.

Being listed never guarantees that a shop is available: every emergency request still has to be accepted by the shop.

## Where it is used

The emergency page (`/emergency`) loads its shop list and the shop choices in the request form from this endpoint. Its "Shops offering emergency visits" section has a location search box that calls the endpoint with `location`.

## Code and tests

- Route: `backend/src/routes/shops.js`
- Controller: `backend/src/controllers/shopController.js`
- Service: `listEmergencyShops` and `parseEmergencyFilters` in `backend/src/services/shopService.js`
- Model: `countEmergencyShops` and `findEmergencyShops` in `backend/src/models/shopModel.js`

To run the tests: `cd backend && node --test src/routes/emergencyShopSearch.test.js`. They run against the real migrations in an in-memory PostgreSQL (PGlite), so no database or `.env` is needed.
