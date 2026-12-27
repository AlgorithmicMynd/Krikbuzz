import { createServer } from "node:http";
import { app } from "./app.js";
import { startDemo } from "./cricket/simulator.js";
import { attachWebSocketHub } from "./realtime/hub.js";

const port = Number(process.env.PORT ?? 3000);
const server = createServer(app);
attachWebSocketHub(server);

await startDemo();

server.listen(port, "127.0.0.1", () => {
  console.log(`Krikbuzz API ready at http://127.0.0.1:${port}`);
});
