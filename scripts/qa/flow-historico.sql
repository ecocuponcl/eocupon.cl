-- Solo lectura. Usar en una copia autorizada antes de actualizar desde la versión 35.
-- No envía identificadores, correos ni importes individuales.
with contracts as (
 select flow_subscription_id, flow_customer_id, flow_plan, billing_period,
        count(*) over(partition by flow_subscription_id) copies
 from public.profiles where flow_subscription_id is not null
)
select count(*) total,
 count(*) filter(where copies>1) con_id_repetido,
 count(*) filter(where nullif(trim(flow_customer_id),'') is null) sin_cliente,
 count(*) filter(where flow_plan is null) sin_plan_explicito,
 count(*) filter(where billing_period is null or flow_plan='agencia'
   or (flow_plan='business' and billing_period='anual')) sin_oferta_automatica
from contracts;

select status, count(*) pagos,
 count(*) filter(where amount is null or amount<=0) monto_invalido,
 count(*) filter(where nullif(trim(commerce_order),'') is null) sin_orden
from public.flow_payments group by status;
