## Tracking Service - Manual Testing Guide

This document shows how to run and manually test the `scmtp-tracking-service` using `grpcurl`.

---

### **1. Start the service**

From the project root:

```bash
npm install
npm run build
npm start
```

Expected console output (example):

```text
Tracking gRPC server is listening on 0.0.0.0:50051
```

---

### **2. List services and methods (with local proto)**

#### **2.1 List all services**

```bash
grpcurl -plaintext \
  -import-path src/proto \
  -proto tracking.proto \
  list
```

**Expected output (at least):**

```text
tracking.TrackingService
```

#### **2.2 List methods of `TrackingService`**

```bash
grpcurl -plaintext \
  -import-path src/proto \
  -proto tracking.proto \
  list tracking.TrackingService
```

**Expected output:**

```text
tracking.TrackingService.StreamVehicleLocation
tracking.TrackingService.UpdateVehicleLocation
```

---

### **3. Test `UpdateVehicleLocation` (unary RPC)**

You can send fields in either `snake_case` (as in the proto) or `camelCase`.

#### **3.1 Using snake_case**

```bash
grpcurl -plaintext \
  -import-path src/proto \
  -proto tracking.proto \
  -d '{
    "vehicle_id": "bus-123",
    "route_id": "route-42",
    "latitude": 12.9716,
    "longitude": 77.5946
  }' \
  localhost:50051 tracking.TrackingService.UpdateVehicleLocation
```

**Expected response:**

```json
{
  "success": true
}
```

#### **3.2 Using camelCase**

```bash
grpcurl -plaintext \
  -import-path src/proto \
  -proto tracking.proto \
  -d '{
    "vehicleId": "bus-123",
    "routeId": "route-42",
    "latitude": 12.9716,
    "longitude": 77.5946
  }' \
  localhost:50051 tracking.TrackingService.UpdateVehicleLocation
```

**Expected response:**

```json
{
  "success": true
}
```

#### **3.3 Invalid request example**

```bash
grpcurl -plaintext \
  -import-path src/proto \
  -proto tracking.proto \
  -d '{
    "latitude": 12.9716,
    "longitude": 77.5946
  }' \
  localhost:50051 tracking.TrackingService.UpdateVehicleLocation
```

**Expected error:**

```text
ERROR:
  Code: InvalidArgument
  Message: route_id and vehicle_id are required
```

---

### **4. Test `StreamVehicleLocation` (server streaming)**

This RPC lets a client subscribe to live location updates for a specific route.

#### **4.1 Start a subscriber (Terminal 1)**

```bash
grpcurl -plaintext \
  -import-path src/proto \
  -proto tracking.proto \
  -d '{"route_id": "route-42"}' \
  localhost:50051 tracking.TrackingService.StreamVehicleLocation
```

The command will stay open, waiting for streamed messages.

#### **4.2 Publish locations (Terminal 2)**

Send one or more updates using either naming style.

Example (snake_case):

```bash
grpcurl -plaintext \
  -import-path src/proto \
  -proto tracking.proto \
  -d '{
    "vehicle_id": "bus-123",
    "route_id": "route-42",
    "latitude": 12.9716,
    "longitude": 77.5946
  }' \
  localhost:50051 tracking.TrackingService.UpdateVehicleLocation
```

**Expected response in Terminal 2:**

```json
{
  "success": true
}
```

**Expected streamed message in Terminal 1:**

```json
{
  "vehicle_id": "bus-123",
  "route_id": "route-42",
  "latitude": 12.9716,
  "longitude": 77.5946,
  "timestamp": "1732900000000" // example timestamp; value will differ
}
```

If you send multiple `UpdateVehicleLocation` calls for the same `route_id`, they should all appear in the subscriber stream.

---

### **5. Quick Docker test (optional)**

Build image:

```bash
docker build -t scmtp-tracking-service .
```

Run the container:

```bash
docker run --rm -p 50051:50051 scmtp-tracking-service
```

Then repeat the same `grpcurl` commands above against `localhost:50051`.


