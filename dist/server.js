"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createGrpcServer = createGrpcServer;
const node_path_1 = __importDefault(require("node:path"));
const grpc = __importStar(require("@grpc/grpc-js"));
const protoLoader = __importStar(require("@grpc/proto-loader"));
// Use a path that works both in TypeScript (src) and compiled JS (dist).
// - When running from src: __dirname = <root>/src  -> ../src/proto
// - When running from dist: __dirname = <root>/dist -> ../src/proto
const PROTO_PATH = node_path_1.default.resolve(__dirname, "../src/proto/tracking.proto");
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
const trackingProto = grpc.loadPackageDefinition(packageDefinition).tracking;
// In-memory subscription registry:
// route_id -> Set of active server streams
const subscribers = new Map();
function streamVehicleLocation(call) {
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
        console.log(`Client unsubscribed from route ${routeId}. Remaining subscribers: ${routeSubscribers?.size ?? 0}`);
    });
    call.on("error", (err) => {
        console.error("Stream error:", err);
        routeSubscribers?.delete(call);
    });
    call.on("close", () => {
        routeSubscribers?.delete(call);
    });
}
function updateVehicleLocation(call, callback) {
    // Normalise field names so both snake_case and camelCase work
    const raw = call.request;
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
    const locWithTimestamp = {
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
        console.log(`Broadcasted location for vehicle ${locWithTimestamp.vehicle_id} on route ${locWithTimestamp.route_id} to ${routeSubscribers.size} subscriber(s)`);
    }
    else {
        console.log(`Received location for vehicle ${locWithTimestamp.vehicle_id} on route ${locWithTimestamp.route_id} with no active subscribers`);
    }
    // Here you could also publish VehicleLocationUpdated events to Kafka
    // using a Kafka client (e.g., kafkajs or node-rdkafka).
    callback(null, { success: true });
}
function createGrpcServer() {
    const server = new grpc.Server();
    const handlers = {
        StreamVehicleLocation: streamVehicleLocation,
        UpdateVehicleLocation: updateVehicleLocation
    };
    server.addService(trackingProto.TrackingService.service, handlers);
    return server;
}
