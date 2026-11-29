-- Preserve legacy one-use coupon distribution while enabling per-user multi-use templates.
alter table public.coupons add column if not exists multi_use_personal boolean not null default false;
update public.coupons set multi_use_personal=true where distribution_template=true and max_recipients>1 and max_uses=1;
CREATE OR REPLACE FUNCTION public.admin_distribute_coupon(p_coupon_id uuid, p_target text DEFAULT 'customers'::text, p_single_user_id uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 v_template public.coupons%rowtype;
 v_target record;
 v_new_id uuid;
 v_code text;
 v_count integer:=0;
 v_recipient_limit integer;
 v_issued_max_uses integer;
begin
 if auth.uid() is null or not (public.has_admin_access(auth.uid()) or public.admin_has_permission('promotions.manage','global',null))
 then raise exception 'missing_promotions_manage_permission'; end if;
 if p_target not in ('customers','single','customers_1','customers_2','customers_3','customers_4','customers_5') then raise exception 'invalid_coupon_audience'; end if;
 if p_target='single' and p_single_user_id is null then raise exception 'حدد حساب الزبون'; end if;
 select * into v_template from public.coupons
 where id=p_coupon_id and distribution_template=true and active=true
  and (expires_at is null or expires_at>now())
  and used_count < case when multi_use_personal then max_recipients else max_uses end
 for update;
 if not found then raise exception 'الكوبون متوقف أو منتهي أو وصل الحد الأعلى للتوزيع'; end if;
 v_recipient_limit:=case when v_template.multi_use_personal then v_template.max_recipients else v_template.max_uses end;
 v_issued_max_uses:=case when v_template.multi_use_personal then v_template.max_uses else 1 end;
 if p_target='single' and (not exists(select 1 from public.user_roles r where r.user_id=p_single_user_id and r.role='customer')
  or exists(select 1 from public.user_roles r where r.user_id=p_single_user_id and r.role in ('driver','worker','large_driver')))
 then raise exception 'المستخدم المحدد ليس حساب زبون مؤهلاً'; end if;
 for v_target in
  with activity as (select customer_id,count(*)::integer request_count from public.service_requests
   where created_at>=now()-interval '7 days' and status::text<>'cancelled' group by customer_id)
  select p.id from public.profiles p left join activity a on a.customer_id=p.id
  where exists(select 1 from public.user_roles r where r.user_id=p.id and r.role='customer')
   and not exists(select 1 from public.user_roles r where r.user_id=p.id and r.role in ('driver','worker','large_driver'))
   and case p_target when 'customers' then true when 'single' then p.id=p_single_user_id
    when 'customers_1' then coalesce(a.request_count,0)=1 when 'customers_2' then coalesce(a.request_count,0)=2
    when 'customers_3' then coalesce(a.request_count,0)=3 when 'customers_4' then coalesce(a.request_count,0)=4
    when 'customers_5' then coalesce(a.request_count,0)>=5 else false end
  order by p.created_at,p.id
 loop
  exit when v_template.used_count>=v_recipient_limit;
  if exists(select 1 from public.coupon_assignments a join public.coupons issued on issued.id=a.coupon_id
   where issued.source_coupon_id=v_template.id and a.user_id=v_target.id) then continue; end if;
  v_new_id:=null;
  loop
   v_code:='MN'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
   insert into public.coupons(code,type,value,max_uses,used_count,min_amount,expires_at,active,
    applicable_request_types,applicable_vehicle_categories,applicable_service_slugs,distribution_template,
    source_coupon_id,issued_to_user_id,category_key,max_discount_iqd,max_recipients,multi_use_personal)
   values(v_code,v_template.type,v_template.value,v_issued_max_uses,0,v_template.min_amount,v_template.expires_at,true,
    v_template.applicable_request_types,v_template.applicable_vehicle_categories,v_template.applicable_service_slugs,
    false,v_template.id,v_target.id,v_template.category_key,v_template.max_discount_iqd,1,v_template.multi_use_personal)
   on conflict(code) do nothing returning id into v_new_id;
   exit when v_new_id is not null;
  end loop;
  insert into public.coupon_assignments(coupon_id,user_id,assigned_by) values(v_new_id,v_target.id,auth.uid());
  insert into public.coupon_usage_steps(coupon_id,usage_number,discount_percent)
   select v_new_id,usage_number,discount_percent from public.coupon_usage_steps where coupon_id=v_template.id;
  insert into public.notifications(user_id,type,title,body,link,data) values(v_target.id,'coupon_received',
   'وصلك كوبون شخصي من ممنون 🎁','رمزك الخاص: '||v_code||' — هذا الرمز مرتبط بحسابك فقط.','/coupons',
   jsonb_build_object('coupon_id',v_new_id,'code',v_code,'category',v_template.category_key,'type',v_template.type,
    'value',v_template.value,'max_uses',v_issued_max_uses,'max_discount_iqd',v_template.max_discount_iqd,'expires_at',v_template.expires_at));
  v_count:=v_count+1;v_template.used_count:=v_template.used_count+1;
 end loop;
 update public.coupons set used_count=v_template.used_count,updated_at=now() where id=v_template.id;
 perform public.log_admin_action('distribute_personal_coupon','coupon',v_template.id::text,
  jsonb_build_object('target',p_target,'sent',v_count,'category',v_template.category_key));
 return v_count;
end;$function$


CREATE OR REPLACE FUNCTION public.admin_save_coupon_v4(p_id uuid, p_code text, p_max_uses integer, p_max_recipients integer, p_expires_at timestamp with time zone, p_active boolean, p_min_amount numeric, p_category_key text, p_max_discount_iqd bigint, p_usage_steps jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_used integer:=0; v_base_max integer; v_step_count integer; v_first_percent numeric;
begin
 if auth.uid() is null or not (public.has_admin_access(auth.uid()) or public.admin_has_permission('promotions.manage','global',null))
 then raise exception 'missing_promotions_manage_permission'; end if;
 if p_max_uses is null or p_max_uses<1 or p_max_uses>1000 or p_max_recipients is null or p_max_recipients<1
 or p_max_recipients>1000000 or p_min_amount is null or p_min_amount<0
 or (p_max_discount_iqd is not null and p_max_discount_iqd<1) or jsonb_typeof(p_usage_steps)<>'array'
 then raise exception 'invalid_coupon_settings'; end if;
 select count(*) into v_step_count from jsonb_array_elements(p_usage_steps);
 if v_step_count<>p_max_uses then raise exception 'عدد نسب الخصم يجب أن يساوي عدد مرات الاستخدام'; end if;
 select value::text::numeric into v_first_percent from jsonb_array_elements_text(p_usage_steps) with ordinality where ordinality=1;
 if v_first_percent is null or v_first_percent<=0 or v_first_percent>100 or exists(
  select 1 from jsonb_array_elements_text(p_usage_steps) x
  where x.value !~ '^[0-9]+(\.[0-9]{1,2})?$' or x.value::numeric<=0 or x.value::numeric>100
 ) then raise exception 'نسب الخصم يجب أن تكون أكبر من صفر ولا تتجاوز 100 بالمئة'; end if;
 if p_id is not null then
  select used_count into v_used from public.coupons where id=p_id and distribution_template=true for update;
  if not found then raise exception 'coupon_template_not_found'; end if;
  if p_max_recipients<v_used then raise exception 'عدد المستفيدين لا يمكن أن يقل عن عدد الكوبونات الموزعة'; end if;
 end if;
 v_base_max:=greatest(p_max_uses,v_used,1);
 v_id:=public.admin_save_coupon_v3(p_id,p_code,'percentage',v_first_percent,v_base_max,p_expires_at,p_active,p_min_amount,p_category_key);
 update public.coupons set max_uses=p_max_uses,max_recipients=p_max_recipients,max_discount_iqd=p_max_discount_iqd,multi_use_personal=true,updated_at=now() where id=v_id;
 delete from public.coupon_usage_steps where coupon_id=v_id;
 insert into public.coupon_usage_steps(coupon_id,usage_number,discount_percent)
 select v_id,ordinality::integer,value::text::numeric from jsonb_array_elements(p_usage_steps) with ordinality;
 perform public.log_admin_action(case when p_id is null then 'create_multi_use_coupon_template' else 'update_multi_use_coupon_template' end,
  'coupon',v_id::text,jsonb_build_object('max_uses',p_max_uses,'max_recipients',p_max_recipients,'max_discount_iqd',p_max_discount_iqd,'usage_steps',p_usage_steps));
 return v_id;
end;$function$
;
