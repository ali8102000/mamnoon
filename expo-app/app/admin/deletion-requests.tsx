import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Stack } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { palette, radius, space } from "@/styles/theme";

type RequestRow = { id:string; user_id:string|null; contact_email:string|null; contact_phone:string|null; account_name:string|null; request_note:string|null; source:string; status:string; created_at:string; admin_note:string|null };
const STATUS_LABEL:Record<string,string>={pending_verification:"بانتظار التحقق",under_review:"قيد المراجعة",approved:"تمت الموافقة",rejected:"مرفوض",completed:"مكتمل"};
export default function AccountDeletionRequestsScreen(){
 const {user}=useAuth(); const [rows,setRows]=useState<RequestRow[]>([]); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState<string|null>(null); const [allowed,setAllowed]=useState(false); const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!user?.id){setLoading(false);return;}
  setLoading(true);setError("");
  try{
   const {data:owner,error:ownerError}=await supabase.rpc("is_super_admin",{p_user_id:user.id});
   if(ownerError)throw ownerError;if(owner!==true){setAllowed(false);return;}
   setAllowed(true);
   const {data,error}=await (supabase as any).from("account_deletion_requests").select("id,user_id,contact_email,contact_phone,account_name,request_note,source,status,created_at,admin_note").order("created_at",{ascending:false}).limit(200);
   if(error)throw error;setRows(data??[]);
  }catch(e:any){setError(String(e?.message||"تعذر تحميل الطلبات"));}
  finally{setLoading(false);}
 },[user?.id]);
 useEffect(()=>{void load();},[load]);
 async function setStatus(row:RequestRow,status:string){
  const labels:Record<string,string>={under_review:"نقل الطلب إلى قيد المراجعة؟",approved:"الموافقة على الطلب بعد التحقق من الهوية؟",rejected:"رفض طلب الحذف؟",completed:"تأكيد اكتمال معالجة الطلب؟"};
  Alert.alert("تأكيد الإجراء",labels[status]||"تحديث حالة الطلب؟",[{text:"رجوع",style:"cancel"},{text:"تأكيد",onPress:async()=>{
   setBusy(row.id);try{const now=new Date().toISOString();const changes:any={status,reviewed_by:user?.id,reviewed_at:now,updated_at:now};if(status==="approved")changes.verified_at=now;const {error}=await (supabase as any).from("account_deletion_requests").update(changes).eq("id",row.id);if(error)throw error;await load();}catch(e:any){Alert.alert("تعذر التحديث",String(e?.message||"حاول مرة ثانية"));}finally{setBusy(null);}
  }}]);
 }
 if(loading)return <View style={s.center}><ActivityIndicator size="large" color={palette.brand}/><Text style={s.muted}>جاري تحميل طلبات الحذف...</Text></View>;
 if(!allowed)return <View style={s.center}><Text style={s.title}>هذا القسم متاح للإدارة العليا فقط</Text></View>;
 return <View style={s.page}><Stack.Screen options={{title:"طلبات حذف الحسابات"}}/><ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load}/>}>
  <Text style={s.title}>طلبات حذف الحسابات</Text><Text style={s.muted}>لا تنفّذ حذف الحساب من هذه الصفحة. تحقّق من ملكية الحساب وراجع الالتزامات المالية والقانونية أولاً.</Text>
  {error?<Text style={s.error}>{error}</Text>:null}
  {!rows.length&&!error?<Text style={s.muted}>ماكو طلبات حالياً.</Text>:null}
  {rows.map(row=><View key={row.id} style={s.card}>
   <Text style={s.name}>{row.account_name||"اسم غير مذكور"}</Text>
   <Text style={s.meta}>الحالة: {STATUS_LABEL[row.status]||row.status} · المصدر: {row.source==="app"?"التطبيق":"الويب"}</Text>
   {row.contact_email?<Text style={s.line}>البريد: {row.contact_email}</Text>:null}
   {row.contact_phone?<Text style={s.line}>الهاتف: {row.contact_phone}</Text>:null}
   {row.user_id?<Text style={s.line}>معرّف الحساب: {row.user_id}</Text>:null}
   {row.request_note?<Text style={s.note}>ملاحظة: {row.request_note}</Text>:null}
   <Text style={s.meta}>تاريخ الطلب: {new Date(row.created_at).toLocaleString("ar-IQ")}</Text>
   <View style={s.actions}>
    {row.status==="pending_verification"? <TouchableOpacity disabled={!!busy} onPress={()=>setStatus(row,"under_review")} style={s.action}><Text style={s.actionText}>بدء المراجعة</Text></TouchableOpacity>:null}
    {["pending_verification","under_review"].includes(row.status)?<>
     <TouchableOpacity disabled={!!busy} onPress={()=>setStatus(row,"approved")} style={s.action}><Text style={s.actionText}>موافقة بعد التحقق</Text></TouchableOpacity>
     <TouchableOpacity disabled={!!busy} onPress={()=>setStatus(row,"rejected")} style={[s.action,s.reject]}><Text style={s.actionText}>رفض</Text></TouchableOpacity>
    </>:null}
    {row.status==="approved"?<TouchableOpacity disabled={!!busy} onPress={()=>setStatus(row,"completed")} style={s.action}><Text style={s.actionText}>تأكيد اكتمال المعالجة</Text></TouchableOpacity>:null}
   </View>
   {busy===row.id?<ActivityIndicator color={palette.brand}/>:null}
  </View>)}
 </ScrollView></View>;
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:palette.pageCanvas},content:{padding:space.lg,paddingBottom:50,gap:12},center:{flex:1,alignItems:"center",justifyContent:"center",gap:12,backgroundColor:palette.pageCanvas,padding:24},card:{backgroundColor:palette.surface,borderWidth:1,borderColor:palette.line,borderRadius:radius.lg,padding:14,gap:8},title:{fontSize:20,fontWeight:"900",color:palette.ink,textAlign:"right"},name:{fontSize:16,fontWeight:"900",color:palette.ink,textAlign:"right"},line:{fontSize:12,color:palette.ink,textAlign:"right"},meta:{fontSize:11,color:palette.muted,textAlign:"right"},note:{fontSize:12,color:palette.muted,textAlign:"right"},muted:{fontSize:12,color:palette.muted,textAlign:"right",lineHeight:21},error:{color:palette.danger,textAlign:"right"},actions:{flexDirection:"row",flexWrap:"wrap",gap:7,justifyContent:"flex-end"},action:{backgroundColor:palette.brand,paddingHorizontal:12,paddingVertical:10,borderRadius:10},reject:{backgroundColor:"#9B3333"},actionText:{color:"#fff",fontSize:11,fontWeight:"900"}});
