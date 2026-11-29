-- Personal multi-use coupons: personal ownership, sequential percentages, max discount cap.
alter table public.coupons add column if not exists max_discount_iqd bigint, add column if not exists max_recipients integer not null default 1;
alter table public.coupons drop constraint if exists coupons_max_discount_iqd_check;
alter table public.coupons add constraint coupons_max_discount_iqd_check check (max_discount_iqd is null or max_discount_iqd >= 1);
alter table public.coupons drop constraint if exists coupons_max_recipients_check;
alter table public.coupons add constraint coupons_max_recipients_check check (max_recipients >= 1);
update public.coupons set max_recipients=greatest(max_uses,1),max_uses=1,updated_at=now() where distribution_template=true;
create table if not exists public.coupon_usage_steps (
 coupon_id uuid not null references public.coupons(id) on delete cascade,
 usage_number integer not null check (usage_number>=1),
 discount_percent numeric(5,2) not null check (discount_percent>0 and discount_percent<=100),
 created_at timestamptz not null default now(),
 primary key(coupon_id,usage_number)
);
alter table public.coupon_usage_steps enable row level security;
revoke all on public.coupon_usage_steps from public,anon,authenticated;
alter table public.coupon_redemptions drop constraint if exists coupon_redemptions_coupon_id_user_id_key;
create unique index if not exists coupon_redemptions_coupon_request_key on public.coupon_redemptions(coupon_id,request_id);

CREATE OR REPLACE FUNCTION public.admin_distribute_coupon(p_coupon_id uuid, p_target text DEFAULT 'customers'::text, p_single_user_id uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_template public.coupons%rowtype; v_target record; v_new_id uuid; v_code text; v_count integer:=0;
begin
 if auth.uid() is null or not (public.has_admin_access(auth.uid()) or public.admin_has_permission('promotions.manage','global',null))
 then raise exception 'missing_promotions_manage_permission'; end if;
 if p_target not in ('customers','single','customers_1','customers_2','customers_3','customers_4','customers_5') then raise exception 'invalid_coupon_audience'; end if;
 if p_target='single' and p_single_user_id is null then raise exception 'حدد حساب الزبون'; end if;
 select * into v_template from public.coupons where id=p_coupon_id and distribution_template=true and active=true
  and (expires_at is null or expires_at>now()) and used_count<max_recipients for update;
 if not found then raise exception 'الكوبون متوقف أو منتهي أو وصل الحد الأعلى للتوزيع'; end if;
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
  exit when v_template.used_count>=v_template.max_recipients;
  if exists(select 1 from public.coupon_assignments a join public.coupons issued on issued.id=a.coupon_id
   where issued.source_coupon_id=v_template.id and a.user_id=v_target.id) then continue; end if;
  v_new_id:=null;
  loop
   v_code:='MN'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
   insert into public.coupons(code,type,value,max_uses,used_count,min_amount,expires_at,active,
    applicable_request_types,applicable_vehicle_categories,applicable_service_slugs,distribution_template,
    source_coupon_id,issued_to_user_id,category_key,max_discount_iqd,max_recipients)
   values(v_code,v_template.type,v_template.value,v_template.max_uses,0,v_template.min_amount,v_template.expires_at,true,
    v_template.applicable_request_types,v_template.applicable_vehicle_categories,v_template.applicable_service_slugs,
    false,v_template.id,v_target.id,v_template.category_key,v_template.max_discount_iqd,1)
   on conflict(code) do nothing returning id into v_new_id;
   exit when v_new_id is not null;
  end loop;
  insert into public.coupon_assignments(coupon_id,user_id,assigned_by) values(v_new_id,v_target.id,auth.uid());
  insert into public.coupon_usage_steps(coupon_id,usage_number,discount_percent)
   select v_new_id,usage_number,discount_percent from public.coupon_usage_steps where coupon_id=v_template.id;
  insert into public.notifications(user_id,type,title,body,link,data) values(v_target.id,'coupon_received',
   'وصلك كوبون شخصي من ممنون 🎁','رمزك الخاص: '||v_code||' — هذا الرمز مرتبط بحسابك فقط.','/coupons',
   jsonb_build_object('coupon_id',v_new_id,'code',v_code,'category',v_template.category_key,'type',v_template.type,
    'value',v_template.value,'max_uses',v_template.max_uses,'max_discount_iqd',v_template.max_discount_iqd,'expires_at',v_template.expires_at));
  v_count:=v_count+1; v_template.used_count:=v_template.used_count+1;
 end loop;
 update public.coupons set used_count=v_template.used_count,updated_at=now() where id=v_template.id;
 perform public.log_admin_action('distribute_personal_coupon','coupon',v_template.id::text,
  jsonb_build_object('target',p_target,'sent',v_count,'category',v_template.category_key));
 return v_count;
end;$function$


CREATE OR REPLACE FUNCTION public.admin_list_coupon_issued_codes_v2(p_template_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(coupon_id uuid, source_coupon_id uuid, code text, category_key text, user_id uuid, full_name text, phone text, assigned_at timestamp with time zone, used boolean, active boolean, expires_at timestamp with time zone, discount_type text, discount_value numeric, usage_count integer, max_uses integer, uses_remaining integer, max_discount_iqd bigint, usage_steps jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or not (public.has_admin_access(auth.uid()) or public.admin_has_permission('promotions.read','global',null))
 then raise exception 'missing_promotions_read_permission'; end if;
 return query select c.id,c.source_coupon_id,c.code,c.category_key,a.user_id,p.full_name,p.phone,a.assigned_at,
  c.used_count>=c.max_uses,c.active,c.expires_at,c.type,c.value,c.used_count,c.max_uses,greatest(c.max_uses-c.used_count,0),
  c.max_discount_iqd,coalesce((select jsonb_agg(jsonb_build_object('use',s.usage_number,'percent',s.discount_percent) order by s.usage_number)
   from public.coupon_usage_steps s where s.coupon_id=c.id),'[]'::jsonb)
 from public.coupons c join public.coupon_assignments a on a.coupon_id=c.id left join public.profiles p on p.id=a.user_id
 where c.issued_to_user_id is not null and a.user_id=c.issued_to_user_id and (p_template_id is null or c.source_coupon_id=p_template_id)
 order by a.assigned_at desc limit 1000;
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
 update public.coupons set max_uses=p_max_uses,max_recipients=p_max_recipients,max_discount_iqd=p_max_discount_iqd,updated_at=now() where id=v_id;
 delete from public.coupon_usage_steps where coupon_id=v_id;
 insert into public.coupon_usage_steps(coupon_id,usage_number,discount_percent)
 select v_id,ordinality::integer,value::text::numeric from jsonb_array_elements(p_usage_steps) with ordinality;
 perform public.log_admin_action(case when p_id is null then 'create_multi_use_coupon_template' else 'update_multi_use_coupon_template' end,
  'coupon',v_id::text,jsonb_build_object('max_uses',p_max_uses,'max_recipients',p_max_recipients,'max_discount_iqd',p_max_discount_iqd,'usage_steps',p_usage_steps));
 return v_id;
end;$function$


CREATE OR REPLACE FUNCTION public.apply_coupon_to_existing_request(p_request_id uuid, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r public.service_requests%rowtype;c public.coupons%rowtype;v_percent numeric;v_amount numeric;v_discount numeric;v_redemption_id uuid;
begin
 if auth.uid() is null then raise exception 'سجّل الدخول أولاً'; end if;
 select * into r from public.service_requests where id=p_request_id and customer_id=auth.uid() for update;
 if not found then raise exception 'الطلب غير موجود أو لا تملك صلاحية تعديله'; end if;
 if r.status::text not in ('pending','searching') or r.coupon_id is not null then raise exception 'الكوبون غير متاح لهذا الطلب'; end if;
 if not exists(select 1 from public.user_roles x where x.user_id=auth.uid() and x.role='customer')
  or exists(select 1 from public.user_roles x where x.user_id=auth.uid() and x.role in ('driver','worker','large_driver'))
 then raise exception 'الكوبونات مخصصة لحسابات الزبائن فقط'; end if;
 v_amount:=coalesce(r.price_estimate,r.customer_price);
 if v_amount is null or v_amount<=0 then raise exception 'سعر الطلب غير صالح'; end if;
 select cp.* into c from public.coupons cp join public.coupon_assignments ca on ca.coupon_id=cp.id and ca.user_id=auth.uid()
 where upper(cp.code)=upper(trim(p_code)) and cp.active and (cp.expires_at is null or cp.expires_at>now())
  and cp.used_count<cp.max_uses and v_amount>=cp.min_amount and r.type::text=any(cp.applicable_request_types)
  and (r.type::text<>'taxi' or coalesce(r.vehicle_category::text,'')=any(cp.applicable_vehicle_categories))
  and (r.type::text<>'service' or cardinality(cp.applicable_service_slugs)=0
   or exists(select 1 from public.services s where s.id=r.service_id and s.slug=any(cp.applicable_service_slugs)))
 for update of cp;
 if not found then raise exception 'الكوبون غير متاح لهذا النوع من الطلبات أو لا يطابق شروطه'; end if;
 select discount_percent into v_percent from public.coupon_usage_steps where coupon_id=c.id and usage_number=c.used_count+1;
 if v_percent is not null then v_discount:=round(v_amount*v_percent/100,2);
 elsif c.type='percentage' then v_discount:=round(v_amount*c.value/100,2);
 else v_discount:=least(v_amount,c.value); end if;
 v_discount:=greatest(0,least(v_amount,v_discount,coalesce(c.max_discount_iqd,v_amount)));
 perform set_config('app.allow_coupon_update','on',true);
 update public.service_requests set coupon_code=c.code,coupon_id=c.id,coupon_discount=v_discount,customer_payable=greatest(v_amount-v_discount,0) where id=p_request_id;
 insert into public.coupon_redemptions(coupon_id,user_id,request_id,discount_amount)
 values(c.id,auth.uid(),p_request_id,v_discount) on conflict(coupon_id,request_id) do nothing returning id into v_redemption_id;
 if v_redemption_id is null then raise exception 'تم تسجيل استخدام هذا الكوبون لهذا الطلب مسبقاً'; end if;
 update public.coupons set used_count=used_count+1,updated_at=now() where id=c.id;
 insert into public.coupon_subsidy_ledger(request_id,coupon_id,customer_id,discount_amount,currency,status)
 values(p_request_id,c.id,auth.uid(),v_discount,'IQD','pending_completion') on conflict(request_id) do nothing;
 insert into public.notifications(user_id,type,title,body,link,data) values(auth.uid(),'coupon_redeemed','تم تطبيق الكوبون 🎉',
  'تم خصم '||trim(to_char(v_discount,'FM999999990.##'))||' د.ع من طلبك','/request/'||p_request_id,
  jsonb_build_object('coupon_id',c.id,'request_id',p_request_id,'discount',v_discount,'payable',greatest(v_amount-v_discount,0)));
 return jsonb_build_object('discount',v_discount,'payable',greatest(v_amount-v_discount,0),'coupon_id',c.id,'usage_number',c.used_count+1,'max_uses',c.max_uses);
end;$function$


CREATE OR REPLACE FUNCTION public.apply_coupon_to_new_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.coupons%rowtype; v_percent numeric; v_amount numeric; v_discount numeric;
begin
 if nullif(trim(new.coupon_code),'') is null then
  new.coupon_code:=null;new.coupon_id:=null;new.coupon_discount:=0;new.customer_payable:=coalesce(new.price_estimate,new.customer_price);return new;
 end if;
 if auth.uid() is null or auth.uid() is distinct from new.customer_id then raise exception 'غير مخوّل لاستخدام الكوبون'; end if;
 if not exists(select 1 from public.user_roles r where r.user_id=new.customer_id and r.role='customer')
  or exists(select 1 from public.user_roles r where r.user_id=new.customer_id and r.role in ('driver','worker','large_driver'))
 then raise exception 'الكوبونات مخصصة لحسابات الزبائن فقط'; end if;
 v_amount:=coalesce(new.price_estimate,new.customer_price);
 if v_amount is null or v_amount<=0 then raise exception 'لا يمكن تطبيق كوبون قبل تحديد سعر الطلب'; end if;
 select cp.* into c from public.coupons cp join public.coupon_assignments ca on ca.coupon_id=cp.id and ca.user_id=new.customer_id
 where upper(cp.code)=upper(trim(new.coupon_code)) and cp.active and (cp.expires_at is null or cp.expires_at>now())
  and cp.used_count<cp.max_uses and v_amount>=cp.min_amount and new.type::text=any(cp.applicable_request_types)
  and (new.type::text<>'taxi' or coalesce(new.vehicle_category::text,'')=any(cp.applicable_vehicle_categories))
  and (new.type::text<>'service' or cardinality(cp.applicable_service_slugs)=0
   or exists(select 1 from public.services s where s.id=new.service_id and s.slug=any(cp.applicable_service_slugs)))
 for update of cp;
 if not found then raise exception 'الكوبون غير متاح لهذا النوع من الطلبات أو لا يطابق شروطه'; end if;
 select discount_percent into v_percent from public.coupon_usage_steps where coupon_id=c.id and usage_number=c.used_count+1;
 if v_percent is not null then v_discount:=round(v_amount*v_percent/100,2);
 elsif c.type='percentage' then v_discount:=round(v_amount*c.value/100,2);
 else v_discount:=least(v_amount,c.value); end if;
 v_discount:=greatest(0,least(v_amount,v_discount,coalesce(c.max_discount_iqd,v_amount)));
 new.coupon_code:=c.code;new.coupon_id:=c.id;new.coupon_discount:=v_discount;new.customer_payable:=greatest(v_amount-v_discount,0);
 return new;
end;$function$


CREATE OR REPLACE FUNCTION public.get_my_coupons_v4()
 RETURNS TABLE(id uuid, code text, type text, value numeric, min_amount numeric, expires_at timestamp with time zone, active boolean, assigned_at timestamp with time zone, used boolean, applicable_request_types text[], applicable_vehicle_categories text[], applicable_service_slugs text[], category_key text, used_count integer, max_uses integer, uses_remaining integer, max_discount_iqd bigint, usage_steps jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select c.id,c.code,c.type,c.value,c.min_amount,c.expires_at,c.active,a.assigned_at,c.used_count>=c.max_uses,
  c.applicable_request_types,c.applicable_vehicle_categories,c.applicable_service_slugs,c.category_key,c.used_count,c.max_uses,
  greatest(c.max_uses-c.used_count,0),c.max_discount_iqd,
  coalesce((select jsonb_agg(jsonb_build_object('use',s.usage_number,'percent',s.discount_percent) order by s.usage_number)
   from public.coupon_usage_steps s where s.coupon_id=c.id),'[]'::jsonb)
 from public.coupon_assignments a join public.coupons c on c.id=a.coupon_id
 where auth.uid() is not null and a.user_id=auth.uid()
  and exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role='customer')
  and not exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role in ('driver','worker','large_driver'))
 order by a.assigned_at desc;
$function$


CREATE OR REPLACE FUNCTION public.preview_my_coupon(p_code text, p_amount numeric)
 RETURNS TABLE(coupon_id uuid, code text, discount numeric, payable numeric, type text, value numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.coupons%rowtype;v_percent numeric;v_discount numeric;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
 if not exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role='customer')
  or exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role in ('driver','worker','large_driver'))
 then raise exception 'الكوبونات مخصصة لحسابات الزبائن فقط'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'قيمة الطلب غير صالحة'; end if;
 select cp.* into c from public.coupons cp join public.coupon_assignments ca on ca.coupon_id=cp.id and ca.user_id=auth.uid()
 where upper(cp.code)=upper(trim(p_code)) and cp.active and (cp.expires_at is null or cp.expires_at>now())
  and cp.used_count<cp.max_uses and p_amount>=cp.min_amount limit 1;
 if not found then raise exception 'الكوبون غير متاح لحسابك أو منتهي أو لا يطابق شروط الطلب'; end if;
 select discount_percent into v_percent from public.coupon_usage_steps where coupon_id=c.id and usage_number=c.used_count+1;
 if v_percent is not null then v_discount:=round(p_amount*v_percent/100,2);
 elsif c.type='percentage' then v_discount:=round(p_amount*c.value/100,2);
 else v_discount:=least(p_amount,c.value); end if;
 v_discount:=greatest(0,least(p_amount,v_discount,coalesce(c.max_discount_iqd,p_amount)));
 return query select c.id,c.code,v_discount,greatest(p_amount-v_discount,0),c.type,c.value;
end;$function$


CREATE OR REPLACE FUNCTION public.preview_my_coupon_for_request(p_code text, p_amount numeric, p_request_type text, p_vehicle_category text DEFAULT NULL::text, p_service_slug text DEFAULT NULL::text)
 RETURNS TABLE(coupon_id uuid, code text, discount numeric, payable numeric, type text, value numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.coupons%rowtype;v_percent numeric;v_discount numeric;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
 if not exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role='customer')
  or exists(select 1 from public.user_roles r where r.user_id=auth.uid() and r.role in ('driver','worker','large_driver'))
 then raise exception 'الكوبونات مخصصة لحسابات الزبائن فقط'; end if;
 if p_amount is null or p_amount<=0 or p_request_type not in ('taxi','service') then raise exception 'بيانات الطلب غير صالحة'; end if;
 select cp.* into c from public.coupons cp join public.coupon_assignments ca on ca.coupon_id=cp.id and ca.user_id=auth.uid()
 where upper(cp.code)=upper(trim(p_code)) and cp.active and (cp.expires_at is null or cp.expires_at>now())
  and cp.used_count<cp.max_uses and p_amount>=cp.min_amount and p_request_type=any(cp.applicable_request_types)
  and (p_request_type<>'taxi' or coalesce(p_vehicle_category,'')=any(cp.applicable_vehicle_categories))
  and (p_request_type<>'service' or cardinality(cp.applicable_service_slugs)=0 or coalesce(p_service_slug,'')=any(cp.applicable_service_slugs))
 limit 1;
 if not found then raise exception 'الكوبون غير متاح لهذا النوع من الطلبات أو لا يطابق شروطه'; end if;
 select discount_percent into v_percent from public.coupon_usage_steps where coupon_id=c.id and usage_number=c.used_count+1;
 if v_percent is not null then v_discount:=round(p_amount*v_percent/100,2);
 elsif c.type='percentage' then v_discount:=round(p_amount*c.value/100,2);
 else v_discount:=least(p_amount,c.value); end if;
 v_discount:=greatest(0,least(p_amount,v_discount,coalesce(c.max_discount_iqd,p_amount)));
 return query select c.id,c.code,v_discount,greatest(p_amount-v_discount,0),c.type,c.value;
end;$function$


CREATE OR REPLACE FUNCTION public.record_new_request_coupon()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_redemption_id uuid;
begin
 if new.coupon_id is not null then
  insert into public.coupon_redemptions(coupon_id,user_id,request_id,discount_amount)
  values(new.coupon_id,new.customer_id,new.id,new.coupon_discount)
  on conflict(coupon_id,request_id) do nothing returning id into v_redemption_id;
  if v_redemption_id is not null then
   update public.coupons set used_count=used_count+1,updated_at=now() where id=new.coupon_id;
   insert into public.coupon_subsidy_ledger(request_id,coupon_id,customer_id,discount_amount,currency,status)
   values(new.id,new.coupon_id,new.customer_id,new.coupon_discount,'IQD','pending_completion') on conflict(request_id) do nothing;
   insert into public.notifications(user_id,type,title,body,link,data) values(new.customer_id,'coupon_redeemed',
    'تم تطبيق الكوبون 🎉','تم خصم '||trim(to_char(new.coupon_discount,'FM999999990.##'))||' د.ع من طلبك',
    '/request/'||new.id,jsonb_build_object('coupon_id',new.coupon_id,'request_id',new.id,'discount',new.coupon_discount,'payable',new.customer_payable));
  end if;
 end if;
 return new;
end;$function$


revoke all on function public.admin_save_coupon_v4(uuid,text,integer,integer,timestamptz,boolean,numeric,text,bigint,jsonb) from public,anon;
grant execute on function public.admin_save_coupon_v4(uuid,text,integer,integer,timestamptz,boolean,numeric,text,bigint,jsonb) to authenticated;
revoke all on function public.admin_list_coupon_issued_codes_v2(uuid) from public,anon;
grant execute on function public.admin_list_coupon_issued_codes_v2(uuid) to authenticated;
revoke all on function public.get_my_coupons_v4() from public,anon;
grant execute on function public.get_my_coupons_v4() to authenticated;
revoke all on function public.apply_coupon_to_existing_request(uuid,text) from public,anon;
grant execute on function public.apply_coupon_to_existing_request(uuid,text) to authenticated;
revoke all on function public.preview_my_coupon(text,numeric) from public,anon;
grant execute on function public.preview_my_coupon(text,numeric) to authenticated;
revoke all on function public.preview_my_coupon_for_request(text,numeric,text,text,text) from public,anon;
grant execute on function public.preview_my_coupon_for_request(text,numeric,text,text,text) to authenticated;
