const h=require("./h.cjs");
// Editar o borrar «la serie» no debe tocar las fechas que se movieron a un expediente al que no tienes acceso.
(async()=>{
const uniq="Serie prueba "+Date.now();
await h.q("update matters set visibility='confidencial', responsible_id=1 where id=3");
await h.q("delete from matter_members where matter_id=3 and user_id=2");
const sid=require("crypto").randomUUID();
const ids=[];for(let i=0;i<3;i++){const r=await h.one("insert into events(title,kind,starts_at,series_id,created_by_id) values($1,'tarea',now()+($2||' days')::interval,$3,2) returning id",[uniq,String(10+i*7),sid]);ids.push(r.id)}
await h.q("update events set matter_id=3, title='Secreto del expediente confidencial' where id=$1",[ids[1]]);
const b=await h.launch();const c=await h.ctxFor(b);const p=await h.login(c,"lucia@bufete.local","demo-bufete-2026");
await p.goto(`/agenda/${ids[1]}/editar`);h.check("Lucía no puede abrir el evento confidencial",(await p.locator("input[name=title]").count())===0);
await p.goto(`/agenda/${ids[0]}/editar`);await p.fill("input[name=title]",uniq+" editado");await p.check("input[name=aplicarSerie]");await p.click("button:has-text('Guardar')");await h.sleep(2500);
const e=await h.one("select title,matter_id from events where id=$1",[ids[1]]);
h.check("«aplicar a la serie» no toca el evento que no puede ver",e.matter_id===3&&e.title==="Secreto del expediente confidencial",JSON.stringify(e));
h.check("sí cambia el que sí ve",(await h.one("select title from events where id=$1",[ids[2]])).title===uniq+" editado");
await h.q("update events set matter_id=3 where id=$1",[ids[1]]);
const mes=(await h.one("select to_char(starts_at,'YYYY-MM') m from events where id=$1",[ids[0]])).m;
p.on("dialog",d=>d.accept());await p.goto(`/agenda?mes=${mes}`);
const li=p.locator("li").filter({hasText:uniq+" editado"}).filter({has:p.locator("summary[aria-label^='Más acciones']")}).first();
await li.scrollIntoViewIfNeeded();await li.locator("summary[aria-label^='Más acciones']").click();
await p.locator("button:has-text('Borrar este y los siguientes')").first().evaluate(el=>el.form.requestSubmit(el));
await h.sleep(2500);
h.check("los que ve se borran",!(await h.one("select 1 from events where id=$1",[ids[2]])));
h.check("«borrar este y los siguientes» no borra el que no puede ver",!!(await h.one("select 1 from events where id=$1",[ids[1]])));
await h.q("delete from events where series_id=$1",[sid]);await h.q("update matters set visibility='abierto', responsible_id=1 where id=3");
await b.close();await h.finish();
})();
