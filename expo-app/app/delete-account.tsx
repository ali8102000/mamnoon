import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Stack, router } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { palette, radius, space } from "@/styles/theme";
export default function DeleteAccountScreen(){
 const {user,profile}=useAuth();const [phone,setPhone]=useState(profile?.phone||"");const [note,setNote]=useState("");const [busy,setBusy]=useState(false);
 async function submit(){
  if(!user?.id){Alert.alert("يلزم تسجيل الدخول","سجّل دخولك حتى نتحقق من الحساب.");return;}
  if(!user.email&&!phone.trim()){Alert.alert("بيانات ناقصة","أضف رقم الهاتف المرتبط بالحساب.");return;}
  Alert.alert("تأكيد طلب الحذف","راح نرسل طلبك للإدارة للمراجعة والتحقق. إرسال الطلب ما يحذف الحساب فوراً.",[{text:"إلغاء",style:"cancel"},{text:"إرسال الطلب",onPress:async()=>{
   setBusy(true);try{
    const {data,error}=await supabase.functions.invoke("account-deletion-request",{body:{email:user.email||"",phone:phone.trim(),account_name:profile?.full_name||"",note:note.trim(),source:"app",website:""}});
    if(error||data?.error)throw new Error(data?.error||error?.message||"تعذر إرسال الطلب");
    Alert.alert("تم استلام الطلب","وصل طلبك إلى إدارة ممنون، وسيتم التحقق من ملكية الحساب قبل أي إجراء.",[{text:"حسناً",onPress:()=>router.back()}]);
   }catch(e:any){Alert.alert("تعذر إرسال الطلب",String(e?.message||"حاول مرة ثانية."));}finally{setBusy(false);}
  }}]);
 }
 return <View style={s.page}><Stack.Screen options={{title:"طلب حذف الحساب"}}/><ScrollView contentContainerStyle={s.content}>
  <Text style={s.title}>طلب حذف حساب ممنون</Text>
  <Text style={s.copy}>يرسل هذا النموذج طلبك إلى إدارة ممنون. لن يُحذف الحساب تلقائياً؛ ستتحقق الإدارة من هويتك وتراجع الطلبات والمعاملات والالتزامات التي قد يلزم الاحتفاظ بها قانونياً.</Text>
  <Text style={s.label}>البريد المرتبط بالحساب</Text><View style={s.readonly}><Text style={s.value}>{user?.email||"لا يوجد بريد مسجل"}</Text></View>
  <Text style={s.label}>رقم الهاتف المرتبط بالحساب</Text><TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="07XXXXXXXXX" placeholderTextColor={palette.muted} style={s.input}/>
  <Text style={s.label}>ملاحظة (اختياري)</Text><TextInput value={note} onChangeText={setNote} multiline maxLength={1000} placeholder="اكتب أي تفاصيل تساعد الإدارة على التحقق" placeholderTextColor={palette.muted} style={[s.input,s.multiline]}/>
  <View style={s.notice}><Text style={s.copy}>لا ترسل كلمة المرور أو رمز التحقق. قد تبقى سجلات المعاملات أو السجلات القانونية المطلوبة محفوظة وفق المتطلبات المعمول بها.</Text></View>
  <TouchableOpacity disabled={busy} onPress={submit} style={s.button}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.buttonText}>إرسال طلب حذف الحساب</Text>}</TouchableOpacity>
  <Text style={s.back} onPress={()=>router.back()}>رجوع</Text>
 </ScrollView></View>;
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:palette.pageCanvas},content:{padding:space.xl,paddingBottom:48,gap:10},title:{fontSize:24,fontWeight:"900",color:palette.ink,textAlign:"right"},copy:{fontSize:13,color:palette.muted,lineHeight:23,textAlign:"right"},label:{fontSize:13,fontWeight:"900",color:palette.ink,textAlign:"right",marginTop:10},input:{borderWidth:1,borderColor:palette.line,borderRadius:radius.md,padding:13,color:palette.ink,backgroundColor:palette.surface,textAlign:"right",fontSize:14},multiline:{minHeight:100,textAlignVertical:"top"},readonly:{padding:13,borderRadius:radius.md,backgroundColor:palette.surface,borderWidth:1,borderColor:palette.line},value:{color:palette.muted,textAlign:"right"},notice:{padding:12,borderRadius:radius.md,backgroundColor:palette.surface,borderWidth:1,borderColor:palette.line},button:{marginTop:12,padding:15,backgroundColor:palette.brand,borderRadius:radius.md,alignItems:"center"},buttonText:{color:"#fff",fontSize:14,fontWeight:"900"},back:{color:palette.brand,fontWeight:"900",textAlign:"center",padding:18}});
