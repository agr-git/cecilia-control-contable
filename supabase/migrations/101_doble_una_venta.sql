-- R6 · El doble responde una venta de World Office POS por su id, sin traer todas (los renglones de cada venta se
-- piden uno por uno: con doble_wo_ventas cada petición cargaba las 206 de octubre y la lectura se demoraba).
create function doble_wo_venta(p_id bigint) returns jsonb
  language sql stable security definer
  set search_path = ''
  as $$
    select jsonb_build_object(
      'id', v.id, 'tipo', v.tipo, 'fecha', v.fecha, 'numero', v.numero, 'prefijo', v.prefijo, 'terminal', v.terminal,
      'idFormaPago', v.id_forma_pago, 'valorTotal', v.valor_total, 'reglones', coalesce(v.cuerpo -> 'reglones', '[]'::jsonb))
    from doble_wo.ventas_pos v where v.id = p_id
  $$;
revoke all on function doble_wo_venta(bigint) from public, anon, authenticated;
grant execute on function doble_wo_venta(bigint) to service_role;
