// SMTP mínimo para pruebas: acepta todo en el puerto dado y guarda cada mensaje en <dir>/<n>.eml
const net = require("net"), fs = require("fs");
const [port, dir] = [Number(process.argv[2]), process.argv[3]];
fs.mkdirSync(dir, { recursive: true });
let n = fs.readdirSync(dir).length;
net.createServer((s) => {
  let data = false, buf = "";
  const w = (t) => s.write(t + "\r\n");
  w("220 sink ESMTP");
  s.on("data", (d) => {
    buf += d.toString("latin1");
    for (;;) {
      if (data) {
        const i = buf.indexOf("\r\n.\r\n");
        if (i < 0) return;
        fs.writeFileSync(`${dir}/${++n}.eml`, buf.slice(0, i));
        buf = buf.slice(i + 5); data = false; w("250 OK queued"); continue;
      }
      const i = buf.indexOf("\r\n");
      if (i < 0) return;
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      const c = line.slice(0, 4).toUpperCase();
      if (c === "EHLO" || c === "HELO") { s.write("250-sink\r\n250 8BITMIME\r\n"); }
      else if (c === "DATA") { data = true; w("354 go"); }
      else if (c === "QUIT") { w("221 bye"); s.end(); }
      else w("250 OK");
    }
  });
}).listen(port, "127.0.0.1", () => console.log("sink " + port));
