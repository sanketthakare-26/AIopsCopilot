# AI Ops Copilot — REST API Specification

All API endpoints return JSON responses.

---

## Base URL
`http://localhost:5000/api`

---

## Endpoints

### 1. Health Check
`GET /health`

**Response `200 OK`**:
```json
{
  "status": "ok",
  "service": "backend",
  "stage": 1
}
```

---

### 2. Submit Alert / Website Analysis
`POST /alerts`

Submits a website URL for automated Playwright inspection, error normalization, and incident creation.

**Request Headers**:
`Content-Type: application/json`

**Request Body**:
```json
{
  "url": "https://example.com"
}
```

**Success Response `201 Created`**:
```json
{
  "success": true,
  "incident_id": "66ce78a1b2f3c4d5e6f7a8b9",
  "status": "classified",
  "data": {
    "id": "66ce78a1b2f3c4d5e6f7a8b9",
    "url": "https://example.com",
    "page_title": "Example Domain",
    "http_status": 200,
    "error_detected": false,
    "error_type": "none",
    "error_category": "none",
    "error_message": "No errors detected during web analysis.",
    "error_signature": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "severity": "low",
    "status": "classified",
    "console_errors": [],
    "network_errors": [],
    "screenshot_reference": "uploads/screenshots/incident_66ce78a1b2f3c4d5e6f7a8b9_1724750000.png",
    "created_at": "2026-08-27T15:00:00.000Z",
    "updated_at": "2026-08-27T15:00:05.000Z"
  }
}
```

**Validation Error `400 Bad Request`**:
```json
{
  "success": false,
  "error": "Unsupported protocol: \"ftp:\". Only \"http:\" and \"https:\" URLs are supported."
}
```

---

### 3. List Incidents
`GET /incidents`

Retrieves a paginated list of recorded incidents with optional filters.

**Query Parameters**:
- `page` (integer, default: 1)
- `limit` (integer, default: 10)
- `status` (string, optional: `new`, `analyzing`, `classified`, `investigating`, `resolved`, `failed`)
- `severity` (string, optional: `low`, `medium`, `high`, `critical`)

**Response `200 OK`**:
```json
{
  "success": true,
  "incidents": [
    {
      "id": "66ce78a1b2f3c4d5e6f7a8b9",
      "url": "https://example.com",
      "error_type": "http_server_error",
      "severity": "high",
      "status": "classified",
      "created_at": "2026-08-27T15:00:00.000Z"
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 10,
    "pages": 1
  }
}
```

---

### 4. Get Incident Details
`GET /incidents/:id`

Retrieves complete evidence and telemetry for a specific incident by MongoDB ID.

**Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "id": "66ce78a1b2f3c4d5e6f7a8b9",
    "url": "https://example.com",
    "page_title": "500 Internal Server Error",
    "http_status": 500,
    "error_detected": true,
    "error_type": "http_server_error",
    "error_category": "server",
    "error_message": "HTTP 500: Internal Server Error returned by host.",
    "error_signature": "a1b2c3d4e5f6...",
    "severity": "high",
    "status": "classified",
    "console_errors": [],
    "network_errors": [],
    "screenshot_reference": "uploads/screenshots/incident_66ce78a1b2f3c4d5e6f7a8b9_1724750000.png"
  }
}
```

**Not Found Response `404 Not Found`**:
```json
{
  "success": false,
  "error": "Incident with ID \"66ce78a1b2f3c4d5e6f7a8b9\" was not found."
}
```
