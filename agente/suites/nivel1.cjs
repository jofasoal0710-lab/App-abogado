// Nivel 1 (básico): entrar y salir, contraseña equivocada, sesión caducada, cambio obligatorio de contraseña y
// verificación en dos pasos de principio a fin (activar, entrar, códigos de recuperación, límite, desactivar, restablecer).
// Deja la base como la encontró (quita el segundo factor y los contadores de intentos al terminar).
const H = require("./h.cjs");
const { check, q, one, waitFor, sleep } = H;
const crypto = require("crypto");

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function totp(secret, step) {
  let bits = 0, value = 0; const out = [];
  for (const c of secret.replace(/\s/g, "")) { value = (value << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  const n = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", Buffer.from(out)).update(n).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}
const nowStep = () => Math.floor(Date.now() / 30000);
const code = (s) => totp(s, nowStep());
const body = (p) => p.locator("body").innerText();
const has = async (p, re) => !!(await waitFor(async () => re.test(await body(p)), 8000));
const USERS = [["admin@bufete.local", "Admin-bufete-2026"], ["lucia@bufete.local", "demo-bufete-2026"], ["marcos@bufete.local", "demo-bufete-2026"]];
const reset = async () => { await q("delete from login_attempts"); await q("update users set mfa_secret=null, mfa_enabled_at=null, mfa_recovery_hashes=null, mfa_last_step=null"); };
// El anti-repetición no deja usar dos veces el mismo intervalo: en las pruebas se olvida entre usos.
const forgetStep = () => q("update users set mfa_last_step=null");

async function typeLogin(p, em, pw) {
  await p.goto("/login");
  await p.fill("input[name=email]", em); await p.fill("input[name=password]", pw);
  await p.click("button[type=submit]");
}

(async () => {
  await reset();
  const b = await H.launch();

  // ---------- Entrar, salir, errores ----------
  for (const [em, pw] of USERS) {
    const who = em.split("@")[0];
    const c = await H.ctxFor(b); const p = await c.newPage();
    await p.goto("/expedientes");
    check(`${who}: sin sesión, una página protegida manda a /login`, new URL(p.url()).pathname === "/login", p.url());
    await typeLogin(p, em, "clave-mala-123");
    check(`${who}: contraseña equivocada avisa sin revelar cuál falló`, await has(p, /Correo o contraseña incorrectos/));
    await typeLogin(p, em.toUpperCase(), pw);
    await p.waitForURL((u) => u.pathname !== "/login", { timeout: 15000 }).catch(() => {});
    check(`${who}: entra aunque escriba el correo en mayúsculas`, new URL(p.url()).pathname !== "/login", p.url());
    const cookies = await c.cookies();
    await p.goto("/cuenta");
    await p.getByRole("button", { name: /Cerrar sesión|Salir/ }).first().click().catch(async () => { await p.locator("form button[title*=Salir], [aria-label*=Cerrar]").first().click(); });
    await p.waitForURL((u) => u.pathname === "/login", { timeout: 10000 }).catch(() => {});
    check(`${who}: «Cerrar sesión» sale`, new URL(p.url()).pathname === "/login", p.url());
    await p.goBack().catch(() => {}); await p.reload();
    check(`${who}: atrás y recargar no devuelven la sesión`, new URL(p.url()).pathname === "/login", p.url());
    const c2 = await H.ctxFor(b); await c2.addCookies(cookies); const p2 = await c2.newPage(); await p2.goto("/cuenta");
    check(`${who}: la cookie copiada deja de valer tras salir`, new URL(p2.url()).pathname === "/login", p2.url());
    await c.close(); await c2.close();
    await q("delete from login_attempts");
  }

  // ---------- Destino tras entrar ----------
  {
    const c = await H.ctxFor(b); const p = await c.newPage();
    await p.goto("/login?next=" + encodeURIComponent("//ejemplo.invalid/x"));
    await p.fill("input[name=email]", USERS[1][0]); await p.fill("input[name=password]", USERS[1][1]); await p.click("button[type=submit]");
    await p.waitForURL((u) => u.pathname !== "/login", { timeout: 15000 }).catch(() => {});
    check("?next= externo no saca de la app", new URL(p.url()).host === new URL(H.BASE).host, p.url());
    // Sesión caducada a mitad del trabajo
    await q("update sessions set expires_at = now() - interval '1 minute' where user_id=(select id from users where email=$1)", [USERS[1][0]]);
    await p.goto("/horas");
    check("sesión caducada: manda a /login", new URL(p.url()).pathname === "/login", p.url());
    await c.close();
  }

  // ---------- Bloqueo por intentos ----------
  {
    const c = await H.ctxFor(b); const p = await c.newPage();
    for (let i = 0; i < 5; i++) { await typeLogin(p, "marcos@bufete.local", "mala-mala-" + i); await has(p, /incorrectos|Demasiados/); }
    await typeLogin(p, "marcos@bufete.local", "demo-bufete-2026");
    check("tras 5 fallos bloquea 15 minutos aunque la clave sea buena", await has(p, /Demasiados intentos fallidos/));
    await q("delete from login_attempts"); await c.close();
  }

  // ---------- Verificación en dos pasos ----------
  for (const [em, pw] of USERS) {
    const who = em.split("@")[0];
    await reset(); await q("delete from sessions");
    const c = await H.ctxFor(b); const p = await H.login(c, em, pw);
    await p.goto("/cuenta");
    await p.getByRole("button", { name: "Activar la verificación en dos pasos" }).click();
    const key = await p.locator("#dos-pasos code").innerText({ timeout: 10000 });
    const secret = key.replace(/\s/g, "");
    check(`${who}: muestra QR y clave de 32 letras`, secret.length === 32 && (await p.locator("#dos-pasos img").count()) === 1, key);
    const confirm = p.locator("#dos-pasos input[name=code]");
    await confirm.fill(totp(secret, nowStep() + 40)); await p.getByRole("button", { name: "Activar", exact: true }).click();
    check(`${who}: código equivocado no activa`, (await has(p, /El código no coincide/)) && !(await one("select mfa_enabled_at e from users where email=$1", [em])).e);
    // Algunas apps copian el código como «123 456»: se escribe tecla a tecla para respetar maxlength.
    const good = code(secret);
    await confirm.fill(""); await confirm.pressSequentially(good.slice(0, 3) + " " + good.slice(3));
    await p.getByRole("button", { name: "Activar", exact: true }).click();
    check(`${who}: activa con el código escrito con espacio`, await has(p, /Verificación en dos pasos activada/));
    const codes = await p.locator('ul[aria-label="Códigos de recuperación"] li').allInnerTexts();
    check(`${who}: entrega 8 códigos de recuperación distintos`, new Set(codes).size === 8, codes.length);
    await sleep(1500);
    check(`${who}: los códigos siguen a la vista`, (await p.locator('ul[aria-label="Códigos de recuperación"] li').count()) === 8);
    await p.getByRole("button", { name: "Ya los guardé" }).click();
    check(`${who}: queda «Activada» con 8 códigos`, await has(p, /Activada[\s\S]*disponibles: 8/));
    await forgetStep();

    // Entrar con segundo factor
    const c2 = await H.ctxFor(b); const s = await c2.newPage();
    await typeLogin(s, em, pw);
    await s.waitForURL("**/login/verificacion", { timeout: 15000 }).catch(() => {});
    check(`${who}: tras la contraseña pide el código`, s.url().endsWith("/login/verificacion"), s.url());
    await s.goto("/expedientes");
    check(`${who}: sin el código no hay sesión`, new URL(s.url()).pathname === "/login", s.url());
    await s.goto("/login/verificacion");
    await s.fill("input[name=code]", totp(secret, nowStep() + 40)); await s.getByRole("button", { name: "Verificar y entrar" }).click();
    check(`${who}: código equivocado avisa`, await has(s, /Código incorrecto o caducado/));
    const used = code(secret);
    await s.locator("input[name=code]").first().fill(used); await s.getByRole("button", { name: "Verificar y entrar" }).click();
    await s.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15000 }).catch(() => {});
    check(`${who}: entra con el código`, !new URL(s.url()).pathname.startsWith("/login"), s.url());
    await c2.close();

    // El mismo código no vale dos veces
    const c3 = await H.ctxFor(b); const t = await c3.newPage();
    await typeLogin(t, em, pw); await t.waitForURL("**/login/verificacion", { timeout: 15000 }).catch(() => {});
    await t.fill("input[name=code]", used); await t.getByRole("button", { name: "Verificar y entrar" }).click();
    check(`${who}: un código ya usado se rechaza`, await has(t, /Código incorrecto o caducado/));

    // Código de recuperación en el teléfono: el campo tiene que admitir letras
    const rec = t.locator("[data-testid=codigo-recuperacion]");
    await t.locator("summary", { hasText: "recuperación" }).click({ timeout: 3000 }).catch(() => {});
    const field = (await rec.count()) ? rec : t.locator("input[name=code]").first();
    check(`${who}: hay un campo para el código de recuperación que abre teclado con letras`, (await field.getAttribute("inputmode")) !== "numeric", await field.getAttribute("inputmode"));
    await field.fill(codes[0].toLowerCase());
    await field.press("Enter");
    await t.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15000 }).catch(() => {});
    check(`${who}: entra con un código de recuperación (en minúsculas)`, !new URL(t.url()).pathname.startsWith("/login"), t.url());
    await t.goto("/cuenta");
    check(`${who}: quedan 7 códigos`, await has(t, /disponibles: 7/));
    await c3.close();

    // Límite de intentos en el segundo paso: tiene que decir qué pasó
    const c4 = await H.ctxFor(b); const u = await c4.newPage();
    await typeLogin(u, em, pw); await u.waitForURL("**/login/verificacion", { timeout: 15000 }).catch(() => {});
    for (let i = 0; i < 6; i++) {
      if (!u.url().includes("verificacion")) break;
      await u.locator("input[name=code]").first().fill("00000" + i);
      await Promise.all([u.waitForResponse((r) => r.request().method() === "POST", { timeout: 10000 }).catch(() => {}), u.getByRole("button", { name: "Verificar y entrar" }).click()]);
      await sleep(900);
    }
    await sleep(1500);
    check(`${who}: al bloquear dice que hay demasiados códigos incorrectos`, /Demasiados códigos incorrectos/.test(await body(u)), u.url());
    await c4.close();
    await q("delete from login_attempts"); await forgetStep();

    // Desactivar exige contraseña y código
    await p.goto("/cuenta");
    await p.locator("#dos-pasos summary").click();
    await p.fill("#dos-pasos input[name=password]", "otra-clave-000"); await p.fill("#dos-pasos input[name=code]", code(secret));
    await p.getByRole("button", { name: /Desactivar la verificación/ }).click();
    check(`${who}: con contraseña mala no desactiva`, await has(p, /Contraseña o código incorrectos/));
    await forgetStep();
    await p.fill("#dos-pasos input[name=password]", pw); await p.fill("#dos-pasos input[name=code]", code(secret));
    await p.getByRole("button", { name: /Desactivar la verificación/ }).click();
    check(`${who}: desactiva con contraseña y código`, !!(await waitFor(async () => !(await one("select mfa_enabled_at e from users where email=$1", [em])).e, 8000)));
    await c.close();
  }

  // ---------- El administrador restablece el segundo factor ----------
  {
    await reset();
    await q("update users set mfa_secret='v1.x.y.z', mfa_enabled_at=now() where email='lucia@bufete.local'");
    const c = await H.ctxFor(b); const p = await H.login(c, ...USERS[0]);
    await p.goto("/equipo");
    await p.locator("summary", { hasText: /Editar/ }).first().waitFor({ timeout: 5000 }).catch(() => {});
    await p.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    await p.getByRole("button", { name: /Quitar su verificación en dos pasos/ }).click();
    check("admin: quita el segundo factor de otra persona", !!(await waitFor(async () => !(await one("select mfa_enabled_at e from users where email='lucia@bufete.local'")).e, 8000)));
    await c.close();
  }

  // ---------- Contraseña provisional ----------
  {
    await reset();
    await q("update users set must_change_password=true, password_changed_at=now() where email='marcos@bufete.local'");
    const c = await H.ctxFor(b); const p = await c.newPage();
    await typeLogin(p, ...USERS[2]); await p.waitForURL("**/cambiar-contrasena**", { timeout: 15000 }).catch(() => {});
    check("provisional: obliga a cambiarla", p.url().includes("/cambiar-contrasena"), p.url());
    await p.goto("/expedientes");
    check("provisional: no deja usar la app sin cambiarla", p.url().includes("/cambiar-contrasena"), p.url());
    const api = await c.request.get("/api/agenda/1/ics");
    check("provisional: la API responde 401", api.status() === 401, api.status());
    await q("update users set password_changed_at=now() - interval '8 days' where email='marcos@bufete.local'");
    const c2 = await H.ctxFor(b); const p2 = await c2.newPage(); await typeLogin(p2, ...USERS[2]);
    check("provisional de hace 8 días: caducada, lo explica", await has(p2, /provisional caducó/));
    await q("update users set must_change_password=false, password_changed_at=null where email='marcos@bufete.local'");
    await c.close(); await c2.close();
  }

  // ---------- Cambiar la contraseña y cerrar las otras sesiones ----------
  {
    await reset(); await q("delete from sessions");
    const [em, pw] = USERS[2];
    const before = (await one("select password_hash h, password_changed_at d from users where email=$1", [em]));
    const c = await H.ctxFor(b); const p = await H.login(c, em, pw);
    const other = await H.ctxFor(b); const o = await H.login(other, em, pw);
    await p.goto("/cuenta");
    await p.getByRole("button", { name: /Cerrar las otras 1 sesión/ }).click();
    check("«Cerrar las otras sesiones» avisa", await has(p, /Se han cerrado 1 sesión|No había otras|Sesiones abiertas/));
    await waitFor(async () => (await one("select count(*)::int n from sessions")).n === 1, 8000);
    await o.goto("/horas");
    check("la otra sesión queda fuera al instante", new URL(o.url()).pathname === "/login", o.url());
    await typeLogin(o, em, pw); await o.waitForURL((u) => u.pathname !== "/login", { timeout: 15000 }).catch(() => {});
    const fill = async (a, n, r) => {
      await p.goto("/cuenta");
      await p.fill("input[name=currentPassword]", a); await p.fill("input[name=newPassword]", n); await p.fill("input[name=confirmPassword]", r);
      await p.getByRole("button", { name: "Cambiar contraseña", exact: true }).click();
    };
    for (const [a, n, r, re, name] of [
      ["mala-clave-000", "nueva-clave-2026", "nueva-clave-2026", /contraseña actual no es correcta/i, "actual equivocada"],
      [pw, "corta", "corta", /al menos 10|10 caracteres/, "nueva demasiado corta"],
      [pw, "nueva-clave-2026", "otra-clave-2026", /no coinciden/, "no coinciden"],
      [pw, pw, pw, /distinta de la actual/, "igual a la actual"],
    ]) {
      await fill(a, n, r);
      // El navegador puede frenar el envío por minlength: entonces no hay aviso del servidor, pero tampoco cambia.
      const native = await p.locator("input[name=newPassword]").evaluate((i) => !i.checkValidity()).catch(() => false);
      check(`cambiar contraseña: ${name} se rechaza`, native || (await has(p, re)));
    }
    await fill(pw, "nueva-clave-2026", "nueva-clave-2026");
    check("cambiar contraseña: cambia y avisa que cerró la otra sesión", await has(p, /Contraseña cambiada/));
    await o.goto("/horas");
    check("cambiar contraseña: la otra sesión queda fuera", new URL(o.url()).pathname === "/login", o.url());
    await p.goto("/horas");
    check("cambiar contraseña: esta sesión sigue", new URL(p.url()).pathname === "/horas", p.url());
    await q("update users set password_hash=$2, password_changed_at=$3 where email=$1", [em, before.h, before.d]);
    await c.close(); await other.close();
  }

  await reset();
  await b.close(); H.finish();
})().catch(async (e) => { console.log("FAIL  la suite se interrumpió → " + e.message.split("\n")[0]); await reset().catch(() => {}); process.exit(1); });
