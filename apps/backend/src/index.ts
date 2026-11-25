import { app } from "./app";
import { config } from "./config";
import { startReminders } from "./push";

app.listen(config.port, () => {
  console.log(`Tako backend running at http://localhost:${config.port}`);
});
startReminders();
