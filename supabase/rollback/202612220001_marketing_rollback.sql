-- Vuelta atrás de 202612220001: los cupones de campaña dejan de reclamarse y de descontar. Las tablas marketing_*
-- se conservan (historial y bajas). Los pedidos ya hechos no cambian.
revoke execute on function public.campana_cupon_reclamar(text, text, text) from anon, authenticated;
revoke execute on function public.campana_cupon_ver(text) from anon, authenticated;
update public.ruleta_giros set vence_en = now() where medio = 'todos' and estado = 'activo' and vence_en > now();
do $$
declare v record; def text;
begin
  for v in select * from (values
    ('public.registro_web_pedido_enviar(text, boolean, jsonb)', 'medio in (''manual'', ''todos'')', 'medio = ''manual'''),
    ('public.culqi_crear_pedido(text, text, jsonb, text)', 'medio in (''linea'', ''todos'')', 'medio = ''linea'''),
    ('public.culqi_iniciar_cobro(text, text)', 'g.medio not in (''linea'', ''todos'')', 'g.medio <> ''linea''')
  ) x(funcion, antes, despues) loop
    def := pg_get_functiondef(v.funcion::regprocedure);
    execute replace(def, v.antes, v.despues);
  end loop;
end $$;
