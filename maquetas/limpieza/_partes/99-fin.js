// ---------- Arranque ----------
ACC.verGuia = () => { E.primera = true; E.guiaCerrada = false; return { arriba: true }; };
// Un enlace a la pantalla en la que ya se está no cambia la dirección: igual cierra lo que esté abierto.
document.addEventListener("click", (ev) => {
  const a = ev.target.closest('a[href^="#"]');
  if (a && a.getAttribute("href") === (location.hash || "#inicio") && hayCapa()) actuar("cerrar");
});
const irASinAncla = irA;
window.removeEventListener("hashchange", irA);
window.addEventListener("hashchange", () => {
  const ancla = E.anclaPend; E.anclaPend = null;
  irASinAncla();
  if (ancla) { const el = $(`#app [data-ancla="${ancla}"]`); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" }); }
});
anchoAntes = window.innerWidth;
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { Object.keys(medidas).forEach((k) => delete medidas[k]); pintarMq(); });
irASinAncla();
