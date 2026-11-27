/* Private server helpers: trailing underscores prevent direct google.script.run calls. */
function authError_(){const e=new Error('Your session has expired. Please log in again.');e.code='UNAUTHENTICATED';return e;}
function email_(value){require_(typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()),'Enter a valid email address.');return value.trim().toLowerCase();}
function password_(value){require_(typeof value==='string'&&value.length>=12&&!bcrypt.truncates(value),'Password must contain at least 12 characters and at most 72 UTF-8 bytes.');}
function digest_(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8).map(b=>(b&255).toString(16).padStart(2,'0')).join('');}
function hashPassword_(password){password_(password);const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Utilities.getUuid()+Utilities.getUuid(),Utilities.Charset.UTF_8).slice(0,16).map(b=>b&255);return bcrypt.hashSync(password,'$2b$12$'+bcrypt.encodeBase64(bytes,16));}
function publicUser_(u){return Object.fromEntries(SCHEMA.employees.map(k=>[k,u[k]||'']));}
function limitAuth_(action){const props=PropertiesService.getScriptProperties();const key='AUTH_RATE_'+action;let r;try{r=JSON.parse(props.getProperty(key)||'null');}catch{}const now=Date.now();if(!r||now-r.start>=900000)r={start:now,count:0};require_(r.count<(action==='register'?20:150),'Too many requests. Please try again later.');r.count++;props.setProperty(key,JSON.stringify(r));}
function audit_(actor,action,target){append_('audit',{id:Utilities.getUuid(),actor,action,target,created:new Date().toISOString()});}
function authentication_(action,p){
 limitAuth_(action);const email=email_(p.email);if(action==='register')password_(p.password);else require_(typeof p.password==='string'&&p.password.length>0&&!bcrypt.truncates(p.password),'Enter your password.');
 const existing=rows_('employees').find(e=>e.email.toLowerCase()===email);let credential=rows_('credentials').find(c=>c.email===email);
 if(action==='register'){
 require_(!credential,'This account already exists. Use Log in.');
 require_(!existing||!['Admin','HR','Team Leader'].includes(existing.role),'This account is managed by your administrator.');
 ['name','department','designation'].forEach(k=>require_(typeof p[k]==='string'&&p[k].trim().length>=2&&p[k].length<=150,'Enter your '+k+'.'));
 const now=new Date().toISOString();const u=existing||{id:Utilities.getUuid(),email,created:now};
 u.name=p.name.trim();u.department=p.department.trim();u.designation=p.designation.trim();u.role='Employee';u.status='Pending';
 const passwordHash=hashPassword_(p.password);
 if(existing)update_('employees',u);else append_('employees',u);
 append_('credentials',{id:Utilities.getUuid(),employeeId:u.id,email,passwordHash,failedAttempts:0,lockedUntil:'',created:now,lastLogin:''});audit_(u.id,'register',u.id);
 return {pending:true,message:'Your account has been created. Admin/HR can now see your profile in Employees. Once approved, log in with your email and password.'};
 }
 // A fixed dummy bcrypt comparison makes unknown accounts follow the same expensive path.
 require_(!credential||!credential.lockedUntil||Date.parse(credential.lockedUntil)<=Date.now(),'Too many failed attempts. Try again after 15 minutes.');
 const valid=bcrypt.compareSync(p.password,credential?credential.passwordHash:'$2b$12$LQv3c1yqBWVHxkd0LHAkCOYHVEfFQRH7V6M4K8E9Q0fR4/46.dJLS');
 if(!credential||!valid){if(credential){credential.failedAttempts=Number(credential.failedAttempts||0)+1;if(credential.failedAttempts>=5){credential.lockedUntil=new Date(Date.now()+900000).toISOString();credential.failedAttempts=0;}update_('credentials',credential);}throw Error('Email or password is incorrect.');}
 const u=rows_('employees').find(e=>e.id===credential.employeeId);require_(u,'Account unavailable. Contact your administrator.');
 require_(u.status==='Active',u.status==='Pending'?'Your account is awaiting Admin/HR approval.':'Your account is inactive. Contact your administrator.');
 credential.failedAttempts=0;credential.lockedUntil='';credential.lastLogin=new Date().toISOString();update_('credentials',credential);
 const token=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
 const created=new Date().toISOString();append_('sessions',{id:Utilities.getUuid(),employeeId:u.id,tokenHash:digest_(token),expires:new Date(Date.now()+SESSION_IDLE_TIMEOUT_MS).toISOString(),revoked:'',created});audit_(u.id,'login',u.id);
 return {token,user:publicUser_(u),db:state_(u)};
}
function revokeSessions_(employeeId){rows_('sessions').filter(s=>s.employeeId===employeeId&&!s.revoked).forEach(s=>{s.revoked=new Date().toISOString();update_('sessions',s);});}
function changePassword_(u,p){password_(p.newPassword);require_(typeof p.currentPassword==='string'&&!bcrypt.truncates(p.currentPassword),'Current password is invalid.');const c=rows_('credentials').find(c=>c.employeeId===u.id);require_(c&&bcrypt.compareSync(p.currentPassword,c.passwordHash),'Current password is incorrect.');c.passwordHash=hashPassword_(p.newPassword);c.failedAttempts=0;c.lockedUntil='';update_('credentials',c);revokeSessions_(u.id);audit_(u.id,'changePassword',u.id);}

// Coordinates are supplied by the device. Legacy clients may record an unavailable status.
function validLocation_(l){return !!l&&l.status==='captured'&&typeof l.latitude==='number'&&isFinite(l.latitude)&&Math.abs(l.latitude)<=90&&typeof l.longitude==='number'&&isFinite(l.longitude)&&Math.abs(l.longitude)<=180&&typeof l.accuracy==='number'&&isFinite(l.accuracy)&&l.accuracy>=0;}
function accessEvent_(u,action,location,attendanceId){
 const book=spreadsheet_();if(!book.getSheetByName('accessEvents')){const sheet=book.insertSheet('accessEvents');sheet.appendRow(SCHEMA.accessEvents);sheet.setFrozenRows(1);}
 const l=location||{};const valid=validLocation_(l);
 const status=valid?'captured':['denied','blocked','timeout','unavailable','unsupported','insecure'].includes(l.status)?l.status:'unavailable';
 const event={id:attendanceId?attendanceId+':'+action:Utilities.getUuid(),employeeId:u.id,action,status,latitude:valid?l.latitude:'',longitude:valid?l.longitude:'',accuracy:valid?l.accuracy:'',created:new Date().toISOString()};append_('accessEvents',event);return event;
}
function setInitialPassword_(u,p){
 require_(['Admin','HR'].includes(u.role),'Permission denied.');const e=rows_('employees').find(e=>e.id===p.employeeId);require_(e,'Employee not found.');
 require_(u.role==='Admin'||!['Admin','HR'].includes(e.role),'Only Admin can manage privileged accounts.');require_(!rows_('credentials').some(c=>c.employeeId===e.id),'This account already has a password.');password_(p.password);
 append_('credentials',{id:Utilities.getUuid(),employeeId:e.id,email:e.email.toLowerCase(),passwordHash:hashPassword_(p.password),failedAttempts:0,lockedUntil:'',created:new Date().toISOString(),lastLogin:''});audit_(u.id,'setInitialPassword',e.id);
}


const resetRequestMessage_='If an eligible account matches this email, a 6-digit password reset code will be sent. Check your inbox and spam folder. You can request another code after 60 seconds.';
const resetOtpErrorMessage_='The verification code is invalid or expired. Request a new code.';
function passwordResetOtpHtml_(otp){
 return `<div style="background:#fdf2f8;padding:30px 12px;font-family:Arial,sans-serif;color:#374151">
  <div style="max-width:560px;margin:auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #fbcfe8">
   <div style="background:linear-gradient(135deg,#9d174d,#db2777);padding:32px;text-align:center;color:white">
    <h1 style="margin:0;font-size:34px">TeamPulse</h1>
    <p style="letter-spacing:4px;font-size:12px">SAWAI ASSOCIATES</p>
    <p style="font-size:13px;margin-bottom:0">People. Progress. Together.</p>
   </div>
   <div style="padding:30px">
    <div style="text-align:center;font-size:40px">🔐</div>
    <h2 style="text-align:center;color:#111827">Your password reset code</h2>
    <p>Hello,</p>
    <p style="line-height:1.7">We received a request to reset your TeamPulse account password. Please use the verification code below to continue.</p>
    <div style="background:#fff1f7;border:2px dashed #f9a8d4;border-radius:14px;text-align:center;padding:25px;margin:25px 0">
     <p style="font-size:12px;color:#9d174d;letter-spacing:2px;font-weight:bold">YOUR VERIFICATION CODE</p>
     <div style="font-size:38px;font-weight:bold;letter-spacing:9px;color:#be185d">${otp}</div>
     <p style="color:#9d174d;font-size:13px">⏱ Valid for 5 minutes</p>
    </div>
    <div style="background:#fff7ed;border-left:4px solid #f59e0b;border-radius:8px;padding:16px">
     <strong style="color:#92400e">Security Reminder</strong>
     <p style="font-size:13px;color:#92400e;line-height:1.6;margin-bottom:0">Never share your OTP with anyone. Our team will never ask for your OTP or password.</p>
    </div>
    <p style="font-size:13px;color:#6b7280;line-height:1.7;margin-top:22px">If you did not request a password reset, simply ignore this email. Your account remains secure.</p>
    <p style="margin-top:28px">Best regards,<br><br><strong style="color:#be185d">TeamPulse Team</strong><br>Sawai Associates</p>
   </div>
   <div style="background:#111827;color:#ffffff;text-align:center;padding:25px">
    <h3 style="margin:0">TeamPulse</h3>
    <p style="font-size:12px;color:#d1d5db">Built for people. Designed for progress.</p>
    <hr style="border:0;border-top:1px solid #374151">
    <p style="font-size:11px;color:#9ca3af">&copy; 2026 Sawai Associates. All rights reserved.</p>
    <p style="font-size:11px;color:#9ca3af">This is an automated security email. Please do not reply.</p>
   </div>
  </div>
 </div>`;
}
function resetConfig_(){
 const secret=PropertiesService.getScriptProperties().getProperty('PASSWORD_RESET_SECRET')||'';
 require_(/^[a-f0-9]{64}$/.test(secret),'Password recovery is not configured. Contact your administrator.');
 return secret;
}
function resetBucket_(key,maximum,windowMs,now){
 const props=PropertiesService.getScriptProperties();let bucket;try{bucket=JSON.parse(props.getProperty(key)||'null');}catch{}
 if(!bucket||!Number.isFinite(bucket.start)||!Number.isFinite(bucket.count)||now-bucket.start>=windowMs)bucket={start:now,count:0,last:0};
 const allowed=bucket.count<maximum;bucket.count++;props.setProperty(key,JSON.stringify(bucket));return {allowed,bucket};
}
function newRecoveryValue_(purpose,secret){
 const props=PropertiesService.getScriptProperties(),counter=Number(props.getProperty('PASSWORD_RESET_COUNTER')||'0')+1;
 require_(Number.isSafeInteger(counter),'Password recovery needs administrator maintenance.');props.setProperty('PASSWORD_RESET_COUNTER',String(counter));
 const value=Utilities.computeHmacSha256Signature('TeamPulse password recovery '+purpose+' v1:'+counter+':'+Utilities.getUuid(),secret,Utilities.Charset.UTF_8).map(b=>(b&255).toString(16).padStart(2,'0')).join('');
 return purpose==='otp'?String(parseInt(value.slice(0,8),16)%1000000).padStart(6,'0'):value;
}
function recoveryHash_(purpose,value,secret){
 return Utilities.computeHmacSha256Signature('TeamPulse password recovery '+purpose+' v1:'+value,secret,Utilities.Charset.UTF_8).map(b=>(b&255).toString(16).padStart(2,'0')).join('');
}
function ensurePasswordResetSheet_(){
 const book=spreadsheet_();let sheet=book.getSheetByName('passwordResets');
 if(!sheet){sheet=book.insertSheet('passwordResets');sheet.appendRow(SCHEMA.passwordResets);sheet.setFrozenRows(1);return;}
 const headers=sheet.getDataRange().getValues()[0]||[],legacy=SCHEMA.passwordResets.slice(0,8);
 require_(JSON.stringify(headers.slice(0,legacy.length))===JSON.stringify(legacy),'Unexpected columns in passwordResets');
 for(let index=legacy.length;index<SCHEMA.passwordResets.length;index++){
  const header=headers[index];
  require_(header===undefined||header===''||header===SCHEMA.passwordResets[index],'Unexpected columns in passwordResets');
  if(header===undefined||header==='')sheet.getRange(1,index+1,1,1).setValues([[SCHEMA.passwordResets[index]]]);
 }
}
function requestPasswordReset_(p){
 const started=Date.now();
 try{
  require_(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).every(k=>k==='email'),'Invalid reset request.');const email=email_(p.email),secret=resetConfig_(),now=Date.now();
  try{
  const global=resetBucket_('RESET_REQUEST_GLOBAL',20,900000,now);if(!global.allowed)return {message:resetRequestMessage_};
  const key='RESET_EMAIL_'+digest_(email),account=resetBucket_(key,5,3600000,now),last=account.bucket.last||0;
  if(!account.allowed||last&&now-last<60000)return {message:resetRequestMessage_};
  account.bucket.last=now;PropertiesService.getScriptProperties().setProperty(key,JSON.stringify(account.bucket));
  ensurePasswordResetSheet_();
  const credentials=rows_('credentials'),matching=credentials.filter(c=>String(c.email).trim().toLowerCase()===email),credential=matching.length===1?matching[0]:null,employee=rows_('employees').find(e=>credential&&e.id===credential.employeeId&&e.status==='Active'&&String(e.email).trim().toLowerCase()===email);
  const otp=newRecoveryValue_('otp',secret),createdAt=new Date(now).toISOString();
  if(!credential||!employee)return {message:resetRequestMessage_};
  for(const row of rows_('passwordResets').filter(r=>r.employeeId===employee.id&&(!r.usedAt||r.resetAuthHash&&!r.resetAuthUsedAt)))updateRaw_('passwordResets',{...row,usedAt:createdAt,resetAuthUsedAt:row.resetAuthHash?createdAt:row.resetAuthUsedAt});
  const id=Utilities.getUuid(),record={id,employeeId:employee.id,tokenHash:'',expires:new Date(now+300000).toISOString(),usedAt:'',createdAt,credentialHash:digest_(credential.passwordHash),emailHash:digest_(email),otpHash:recoveryHash_('otp:'+id,otp,secret),attempts:0,verifiedAt:'',resetAuthHash:'',resetAuthExpires:'',resetAuthUsedAt:''};
  appendRaw_('passwordResets',record);
  try{
   require_(MailApp.getRemainingDailyQuota()>0,'Email unavailable');
   const htmlBody=passwordResetOtpHtml_(otp);
   MailApp.sendEmail({to:email,subject:'TeamPulse - Password Reset OTP',body:'Your TeamPulse password reset code is '+otp+'. It expires in 5 minutes and can only be used once. If you did not request this, ignore this email. Never share this code.',htmlBody,name:'TeamPulse | Sawai Associates'});
  }catch(error){updateRaw_('passwordResets',{...record,usedAt:new Date().toISOString()});console.error('Password reset OTP email delivery unavailable.');}
  return {message:resetRequestMessage_};
  }catch{console.error('Password reset request temporarily unavailable.');return {message:resetRequestMessage_};}
 }finally{
  // Keep the response floor independent of account existence without logging recovery secrets.
  const remaining=2500-(Date.now()-started);if(remaining>0)Utilities.sleep(remaining);
 }
}
function resetOtpError_(){const error=new Error(resetOtpErrorMessage_);error.code='INVALID_RESET_OTP';return error;}
function verifyPasswordReset_(p){
 const started=Date.now();
 try{
  require_(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).every(k=>['email','otp'].includes(k)),'Invalid verification request.');
  const email=email_(p.email),secret=resetConfig_(),now=Date.now();
  require_(resetBucket_('RESET_VERIFY_GLOBAL',100,900000,now).allowed,'Too many verification attempts. Request a new code later.');
  require_(resetBucket_('RESET_VERIFY_EMAIL_'+digest_(email),20,3600000,now).allowed,resetOtpErrorMessage_);
  ensurePasswordResetSheet_();
  const credentialMatches=rows_('credentials').filter(c=>String(c.email).trim().toLowerCase()===email),credential=credentialMatches.length===1?credentialMatches[0]:null;
  const employee=rows_('employees').find(e=>credential&&e.id===credential.employeeId&&e.status==='Active'&&String(e.email).trim().toLowerCase()===email);
  const row=rows_('passwordResets').filter(r=>r.emailHash===digest_(email)&&r.otpHash&&!r.usedAt).slice(-1)[0];
  if(!row||!employee||!credential||row.employeeId!==employee.id)throw resetOtpError_();
  if(!Number.isFinite(Date.parse(row.expires))||Date.parse(row.expires)<=now){updateRaw_('passwordResets',{...row,usedAt:new Date(now).toISOString()});throw resetOtpError_();}
  if(Number(row.attempts||0)>=5){updateRaw_('passwordResets',{...row,usedAt:new Date(now).toISOString()});throw resetOtpError_();}
  if(row.credentialHash!==digest_(credential.passwordHash)||row.emailHash!==digest_(String(employee.email).trim().toLowerCase())){updateRaw_('passwordResets',{...row,usedAt:new Date(now).toISOString()});throw resetOtpError_();}
  const candidate=typeof p.otp==='string'?p.otp:'',valid=/^\d{6}$/.test(candidate)&&row.otpHash===recoveryHash_('otp:'+row.id,candidate,secret);
  if(!valid){const attempts=Number(row.attempts||0)+1;updateRaw_('passwordResets',{...row,attempts,usedAt:attempts>=5?new Date(now).toISOString():row.usedAt});throw resetOtpError_();}
  const authorization=newRecoveryValue_('reset authorization',secret),verifiedAt=new Date(now).toISOString();
  updateRaw_('passwordResets',{...row,usedAt:verifiedAt,verifiedAt,resetAuthHash:recoveryHash_('reset authorization',authorization,secret),resetAuthExpires:new Date(now+300000).toISOString(),resetAuthUsedAt:''});
  return {resetAuthorization:authorization,message:'Code verified. Choose a new password.'};
 }finally{
  const remaining=2500-(Date.now()-started);if(remaining>0)Utilities.sleep(remaining);
 }
}
function resetPassword_(p){
 require_(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).every(k=>['resetAuthorization','newPassword','confirmPassword'].includes(k)),'Invalid reset request.');
 const now=Date.now(),limit=resetBucket_('RESET_SUBMIT_GLOBAL',50,900000,now);require_(limit.allowed,'Too many reset attempts. Please retry later.');
 password_(p.newPassword);require_(p.newPassword===p.confirmPassword,'Passwords do not match.');
 if(typeof p.resetAuthorization!=='string'||! /^[a-f0-9]{64}$/.test(p.resetAuthorization))throw resetOtpError_();
 const secret=resetConfig_();ensurePasswordResetSheet_();
 const row=rows_('passwordResets').find(r=>r.resetAuthHash===recoveryHash_('reset authorization',p.resetAuthorization,secret));
 if(!row||!row.verifiedAt||row.resetAuthUsedAt||!Number.isFinite(Date.parse(row.resetAuthExpires))||Date.parse(row.resetAuthExpires)<=now)throw resetOtpError_();
 const employee=rows_('employees').find(e=>e.id===row.employeeId&&e.status==='Active'),credential=rows_('credentials').find(c=>c.employeeId===row.employeeId);
 if(!employee||!credential||row.credentialHash!==digest_(credential.passwordHash)||row.emailHash!==digest_(String(credential.email).trim().toLowerCase())||row.emailHash!==digest_(String(employee.email).trim().toLowerCase()))throw resetOtpError_();
 const hash=hashPassword_(p.newPassword),usedAt=new Date(now).toISOString();
 updateRaw_('passwordResets',{...row,resetAuthUsedAt:usedAt});
 for(const previous of rows_('passwordResets').filter(r=>r.employeeId===employee.id&&(!r.usedAt||r.resetAuthHash&&!r.resetAuthUsedAt)))updateRaw_('passwordResets',{...previous,usedAt,resetAuthUsedAt:previous.resetAuthHash?usedAt:previous.resetAuthUsedAt});
 revokeSessions_(employee.id);
 updateRaw_('credentials',{...credential,passwordHash:hash,failedAttempts:0,lockedUntil:''});
 try{audit_(employee.id,'passwordReset',employee.id);}catch{console.error('Password reset audit unavailable.');}
 try{MailApp.sendEmail({to:credential.email,subject:'TeamPulse - Your Password Was Reset',body:'Your TeamPulse password was reset successfully. All previous sessions have been signed out. If you did not make this change, contact your administrator immediately. No password is included in this email.',name:'TeamPulse | Sawai Associates'});}catch{console.error('Password reset confirmation email unavailable.');}
 return {message:'Your password has been reset. Sign in with your new password.'};
}
// Owner-run additive migration only. Does not provision Admins or modify existing credentials.
function preparePasswordRecovery_(){
 const lock=LockService.getScriptLock();lock.waitLock(30000);requestBook_=null;
 try{resetConfig_();ensurePasswordResetSheet_();rows_('passwordResets');}finally{requestBook_=null;lock.releaseLock();}
}
