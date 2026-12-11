import http from "node:http";
import crypto from "node:crypto";

// mini URL shortner. It takes a url, cretes a map with key as a random has, and value as passed url and sends the code and new url to the client. The client can visit the url. The router checks for the code in map,if code exists, it returns the original url with 302 temporay redirect.

const sortURLs = new Map<string, string>();
const maxBodySize = 10240;

const server = http.createServer(async (req, res) => {
  const path = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost:3000"}`,
  ).pathname;

  try {
    if (path === "/shorten" && req.method === "POST") {
      let chunks: Buffer[] = [];
      let totalBytes = 0;

      for await (const chunk of req) {
        totalBytes += chunk.length;

        if (totalBytes > maxBodySize) {
          res.writeHead(413, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Payload Too Large" }));
          req.destroy();
          return;
        }

        chunks.push(chunk);
      }

      const body = Buffer.concat(chunks).toString("utf-8");

      try {
        const url = new URL(JSON.parse(body).url);

        if (url.protocol !== "http:" && url.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }

        const code = crypto.randomBytes(4).toString("base64url").slice(0, 6);
        sortURLs.set(code, url.toString());

        res.writeHead(201, {
          "Content-Type": "application/json",
        });

        res.end(
          JSON.stringify({
            code,
            shortUrl: `${req.headers.host}/${code}`,
            originalUrl: url.toString(),
          }),
        );
        return;
      } catch (error) {
        res.writeHead(400, {
          "Content-Type": "application/json",
        });
        res.end(
          JSON.stringify({
            message: "Malformed URl. Try again",
          }),
        );

        return;
      }
    }

    if (
      path?.includes("/") &&
      path.length > 1 &&
      path !== "/shorten" &&
      req.method === "GET"
    ) {
      const code = path.slice(1);
      console.log(code, path);

      const value = sortURLs.get(code);
      console.log("mape", sortURLs);
      console.log(value);

      if (value) {
        res.writeHead(302, {
          "Content-Type": "text/plain",
          Location: value,
        });
        res.end("Found");
        return;
      } else {
        res.writeHead(404, {
          "Content-Type": "text/plain",
        });
        res.end("Resource Not Found");
        return;
      }
    }

    res.writeHead(404, {
      "Content-Type": "text/plain",
    });
    res.end("Page not found");
    return;
  } catch (error) {
    console.log(error);
    res.writeHead(500, {
      "Content-Type": "text/plain",
    });
    res.end("Internal Server Error");

    return;
  }
});

server.listen(3000, () => {
  console.log("Server running on port 3000");
});

server.on("error", (err) => {
  console.log(err);
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  console.log(err);
  server.close(() => process.exit(1));
});

process.on("unhandledRejection", (err) => {
  console.log(err);
  server.close(() => process.exit(1));
});

server.on("clientError", (err, socket) => {
  if (socket.writable) {
    socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
  }
});

// const response = await fetch("http://localhost:3000/shorten", {
//   method: "POST",
//   headers: {
//     "Content-Type": "application/json",
//   },
//   body: JSON.stringify({
//     url: "https://nodejs.org",
//   }),
// });

// console.log(await response.text());
