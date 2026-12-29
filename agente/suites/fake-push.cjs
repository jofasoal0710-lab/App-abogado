// Servicio de empuje falso (HTTPS local): anota cada aviso que recibe y responde 201, como lo haría el de Google o Mozilla.
const https = require("https"), fs = require("fs");
const D = "/tmp/agente/push-fake";
https.createServer({ key: fs.readFileSync(`${D}/k.pem`), cert: fs.readFileSync(`${D}/c.pem`) }, (req, res) => {
  let n = 0; req.on("data", (c) => (n += c.length));
  req.on("end", () => { fs.appendFileSync(`${D}/log.jsonl`, JSON.stringify({ url: req.url, bytes: n, at: Date.now() }) + "\n"); res.writeHead(201); res.end(); });
}).listen(Number(process.argv[2] || 8443), () => console.log("push falso en", process.argv[2] || 8443));
