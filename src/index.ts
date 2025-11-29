import "dotenv/config";
import * as grpc from "@grpc/grpc-js";
import { createGrpcServer } from "./server";

const PORT = process.env.GRPC_PORT || "50051";
const HOST = process.env.GRPC_HOST || "0.0.0.0";

async function main(): Promise<void> {
  const server = createGrpcServer();
  const bindAddress = `${HOST}:${PORT}`;

  server.bindAsync(
    bindAddress,
    grpc.ServerCredentials.createInsecure(),
    (err, port) => {
      if (err) {
        console.error("Failed to bind gRPC server:", err);
        process.exit(1);
      }

      console.log(`Tracking gRPC server is listening on ${HOST}:${port}`);
      server.start();
    }
  );
}

main().catch((err) => {
  console.error("Fatal error while starting server:", err);
  process.exit(1);
});


