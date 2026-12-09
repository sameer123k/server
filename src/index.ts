import { app } from "./app";
import { connectDatabase } from "./config/database";
import { env } from "./config/env";

async function start() {
  if (env.NODE_ENV === "production") {
    try {
      await connectDatabase();
    } catch (error) {
      console.error("Database unavailable. Set MONGODB_URI to a reachable database.");
      console.error(error);
      process.exit(1);
    }
  }

  app.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}`);
  });

  if (env.NODE_ENV !== "production") {
    void connectDatabase().catch((error: unknown) => {
      console.error("Database unavailable. Start MongoDB or set MONGODB_URI.");
      console.error(error);
    });
  }
}

void start();
