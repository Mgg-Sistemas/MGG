-- OC-2026-0299: dos entradas válidas de VIV-013 escribieron 7 → 8 en paralelo.
-- El kardex ya registra ambas unidades. Se corrige únicamente la existencia materializada.
do $$
declare
  producto uuid := 'a5e71ae2-5776-45f0-a339-1c9b33918f23';
  fila public.existencias;
begin
  perform 1 from public.productos where id=producto for update;
  select * into strict fila from public.existencias
    where producto_id=producto and almacen='Los Pinos' for update;
  if fila.stock=6 and fila.costo_promedio=24.4956 then return; end if;
  if fila.stock<>5 or fila.costo_promedio<>23.7575 or
     (select count(*) from public.movimientos where producto_id=producto and almacen='Los Pinos'
      and ref_id='b66f596e-af8f-49bd-b82d-7661096f982b' and tipo='entrada'
      and delta=1 and stock_antes=7 and stock_despues=8 and precio_unitario in (28.5,30.4))<>2
     or exists(select 1 from public.movimientos where producto_id=producto and almacen='Los Pinos'
       and at>'2026-12-15T20:59:20.999Z'::timestamptz)
  then raise exception 'La evidencia o la existencia cambió; revisar VIV-013 antes de corregir'; end if;

  update public.existencias
  set stock=6, costo_promedio=round((7*23.08+30.4+28.5)/9,4), updated_at=now()
  where producto_id=producto and almacen='Los Pinos';
end $$;
