-- VUELTA ATRÁS de 202612010004_ruleta_pesos_privados.sql.
-- Para volver al sorteo anterior hay que aplicar de nuevo 202612010003_ruleta_premios.sql (redefine
-- _ruleta_sortear con su reparto escrito en el código) y después correr este archivo, que borra la
-- tabla privada de pesos. Ojo: el reparto de 202612010003 es el antiguo, no el vigente.
drop table if exists public.ruleta_pesos;
