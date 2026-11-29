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
 select discount_percent into v_percent from public.coupon_usage_steps s where s.coupon_id=c.id and usage_number=c.used_count+1;
 if v_percent is not null then v_discount:=round(p_amount*v_percent/100,2);
 elsif c.type='percentage' then v_discount:=round(p_amount*c.value/100,2);
 else v_discount:=least(p_amount,c.value); end if;
 v_discount:=greatest(0,least(p_amount,v_discount,coalesce(c.max_discount_iqd,p_amount)));
 return query select c.id,c.code,v_discount,greatest(p_amount-v_discount,0),c.type,c.value;
end;$function$
;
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
 select discount_percent into v_percent from public.coupon_usage_steps s where s.coupon_id=c.id and usage_number=c.used_count+1;
 if v_percent is not null then v_discount:=round(p_amount*v_percent/100,2);
 elsif c.type='percentage' then v_discount:=round(p_amount*c.value/100,2);
 else v_discount:=least(p_amount,c.value); end if;
 v_discount:=greatest(0,least(p_amount,v_discount,coalesce(c.max_discount_iqd,p_amount)));
 return query select c.id,c.code,v_discount,greatest(p_amount-v_discount,0),c.type,c.value;
end;$function$
;
