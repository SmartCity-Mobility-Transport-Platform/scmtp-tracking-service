import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

// Use a path that works both in TypeScript (src) and compiled JS (dist).
// - When running from src: __dirname = <root>/src  -> ./proto
// - When running from dist: __dirname = <root>/dist -> ./proto
const PROTO_PATH = path.resolve(__dirname, "./proto/tracking.proto");

// Load proto definition dynamically
const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  // Preserve field names as defined in .proto (snake_case),
  // so they line up with the proto schema and JSON sent via grpcurl.
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const trackingProto: any = grpc.loadPackageDefinition(packageDefinition).tracking;

// Types for request/response payloads
export interface VehicleRequest {
  route_id: string;
}

export interface VehicleLocation {
  vehicle_id: string;
  route_id: string;
  latitude: number;
  longitude: number;
  timestamp: string | number; // proto-loader maps int64 to string by default
}

export interface Ack {
  success: boolean;
}

type GrpcServerWritableStream<Req, Res> = grpc.ServerWritableStream<Req, Res>;

interface TrackingServiceHandlers extends grpc.UntypedServiceImplementation {
  StreamVehicleLocation: grpc.handleServerStreamingCall<VehicleRequest, VehicleLocation>;
  UpdateVehicleLocation: grpc.handleUnaryCall<VehicleLocation, Ack>;
}

// In-memory subscription registry:
// route_id -> Set of active server streams
const subscribers = new Map<
  string,
  Set<GrpcServerWritableStream<VehicleRequest, VehicleLocation>>
>();

function streamVehicleLocation(
  call: GrpcServerWritableStream<VehicleRequest, VehicleLocation>
): void {
  const routeId = call.request.route_id;

  if (!routeId) {
    call.destroy(new Error("route_id is required"));
    return;
  }

  let routeSubscribers = subscribers.get(routeId);
  if (!routeSubscribers) {
    routeSubscribers = new Set();
    subscribers.set(routeId, routeSubscribers);
  }

  routeSubscribers.add(call);
  console.log(`Client subscribed to route ${routeId}. Total subscribers: ${routeSubscribers.size}`);

  call.on("cancelled", () => {
    routeSubscribers?.delete(call);
    console.log(
      `Client unsubscribed from route ${routeId}. Remaining subscribers: ${routeSubscribers?.size ?? 0}`
    );
  });

  call.on("error", (err) => {
    console.error("Stream error:", err);
    routeSubscribers?.delete(call);
  });

  call.on("close", () => {
    routeSubscribers?.delete(call);
  });
}

function updateVehicleLocation(
  call: grpc.ServerUnaryCall<VehicleLocation, Ack>,
  callback: grpc.sendUnaryData<Ack>
): void {
  // Normalise field names so both snake_case and camelCase work
  const raw: any = call.request;
  const routeId = raw.route_id ?? raw.routeId;
  const vehicleId = raw.vehicle_id ?? raw.vehicleId;

  if (!routeId || !vehicleId) {
    callback({
      code: grpc.status.INVALID_ARGUMENT,
      message: "route_id and vehicle_id are required"
    });
    return;
  }

  const now = Date.now();
  const locWithTimestamp: VehicleLocation = {
    vehicle_id: vehicleId,
    route_id: routeId,
    latitude: raw.latitude,
    longitude: raw.longitude,
    timestamp: raw.timestamp || now.toString()
  };

  const routeSubscribers = subscribers.get(locWithTimestamp.route_id);
  if (routeSubscribers && routeSubscribers.size > 0) {
    for (const subscriber of routeSubscribers) {
      subscriber.write(locWithTimestamp);
    }
    console.log(
      `Broadcasted location for vehicle ${locWithTimestamp.vehicle_id} on route ${locWithTimestamp.route_id} to ${routeSubscribers.size} subscriber(s)`
    );
  } else {
    console.log(
      `Received location for vehicle ${locWithTimestamp.vehicle_id} on route ${locWithTimestamp.route_id} with no active subscribers`
    );
  }

  // Here you could also publish VehicleLocationUpdated events to Kafka
  // using a Kafka client (e.g., kafkajs or node-rdkafka).

  callback(null, { success: true });
}

export function createGrpcServer(): grpc.Server {
  const server = new grpc.Server();

  const handlers: TrackingServiceHandlers = {
    StreamVehicleLocation: streamVehicleLocation,
    UpdateVehicleLocation: updateVehicleLocation
  };

  server.addService(trackingProto.TrackingService.service, handlers);
  return server;
}


