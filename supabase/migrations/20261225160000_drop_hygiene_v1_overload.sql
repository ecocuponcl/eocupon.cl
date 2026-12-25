-- =============================================================================
-- 20261225160000_drop_hygiene_v1_overload.sql
--
-- Elimina la firma antigua mcp_test_session_hygiene(uuid) que quedó conviviendo
-- con la v2 (uuid, boolean). PostgREST resolvía ambas (HTTP 300 Multiple
-- Choices) al llamarla por REST. Queda únicamente la v2, cuyo parámetro
-- `aggressive` tiene default false y es la usada por las pruebas E2E.
-- =============================================================================

drop function if exists public.mcp_test_session_hygiene(uuid);
