// Stands in for the exchange rate service, so tests don't depend on the internet.
import { createServer } from "node:http";

createServer((request, response) => {
  const quote = new URL(request.url ?? "/", "http://localhost").searchParams.get("symbols");
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify({ rates: quote ? { [quote]: 2.7 } : {} }));
}).listen(4010);
