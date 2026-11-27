import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import {backend,password} from './helpers/backend.mjs';

function recovery(){
 const b=backend('e@company.test');b.properties.PASSWORD_RESET_SECRET='a'.repeat(64);
 b.mail=[];b.waits=[];b.ctx.Utilities.sleep=ms=>b.waits.push(ms);b.ctx.Utilities.computeHmacSha256Signature=(message,key)=>[...crypto.createHmac('sha256',key).update(message).digest()];
 b.ctx.MailApp={getRemainingDailyQuota:()=>100,sendEmail:message=>b.mail.push(message)};
 b.issue=(email='e@company.test')=>b.call('requestPasswordReset',{email},'');
 b.otpFromMail=()=>b.mail.findLast(m=>m.subject==='TeamPulse - Password Reset OTP')?.htmlBody.match(/letter-spacing:9px;color:#be185d">(\d{6})</)[1];
 b.verify=(otp=b.otpFromMail(),email='e@company.test')=>b.call('verifyPasswordReset',{email,otp},'');
 b.reset=(authorization,newPassword='New secure password 2026!')=>b.call('resetPassword',{resetAuthorization:authorization,newPassword,confirmPassword:newPassword},'');
 return b;
}
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
function allowResend(b,email='e@company.test'){const key='RESET_EMAIL_'+hash(email),bucket=JSON.parse(b.properties[key]);bucket.last=Date.now()-61000;b.properties[key]=JSON.stringify(bucket);}

test('reset requests are generic for known and unknown accounts and persist only keyed OTP hashes',()=>{
 const b=recovery(),known=b.issue(),otp=b.otpFromMail(),unknown=b.issue('unknown@example.test');
 assert.deepEqual(JSON.parse(JSON.stringify(known)),JSON.parse(JSON.stringify(unknown)));assert.equal(b.mail.length,1);
 b.sheets.employees.find(row=>row[0]==='x')[6]='Inactive';assert.deepEqual(JSON.parse(JSON.stringify(b.issue('x@company.test'))),JSON.parse(JSON.stringify(known)));
 const row=b.sheets.passwordResets[1],headers=b.sheets.passwordResets[0];
 assert.match(otp,/^\d{6}$/);assert.equal(row[headers.indexOf('otpHash')].length,64);assert.notEqual(row[headers.indexOf('otpHash')],otp);
 assert.equal(JSON.stringify(b.sheets).includes(otp),false);assert.equal(JSON.stringify(known).includes(otp),false);assert.ok(b.waits.every(ms=>ms>2000&&ms<=2500));
 assert.equal(b.mail[0].to,'e@company.test');assert.equal(b.mail[0].subject,'TeamPulse - Password Reset OTP');assert.equal(b.mail[0].name,'TeamPulse | Sawai Associates');
 assert.match(b.mail[0].htmlBody,/TeamPulse/);assert.match(b.mail[0].htmlBody,/SAWAI ASSOCIATES/);assert.match(b.mail[0].htmlBody,/Your password reset code/);assert.match(b.mail[0].htmlBody,/background:#fdf2f8/);assert.match(b.mail[0].htmlBody,/linear-gradient\(135deg,#9d174d,#db2777\)/);assert.match(b.mail[0].htmlBody,/5 minutes/);assert.match(b.mail[0].htmlBody,/Never share your OTP/);assert.match(b.mail[0].htmlBody,/automated security email/i);
 const wrong=otp==='000000'?'000001':'000000',knownVerify=b.verify(wrong),unknownVerify=b.verify(wrong,'unknown@example.test');assert.deepEqual(JSON.parse(JSON.stringify(knownVerify)),JSON.parse(JSON.stringify(unknownVerify)));
 const lookup=b.call('checkAccount',{email:'e@company.test'},''),absent=b.call('checkAccount',{email:'absent@example.test'},'');assert.deepEqual(JSON.parse(JSON.stringify(lookup)),JSON.parse(JSON.stringify(absent)));assert.equal(lookup.data.exists,undefined);
});

test('verified OTP grants a one-use reset authorization and reset revokes sessions using existing bcrypt policy',()=>{
 const b=recovery();b.issue();const otp=b.otpFromMail(),verified=b.verify(otp),authorization=verified.data.resetAuthorization;
 assert.equal(verified.ok,true);assert.match(authorization,/^[a-f0-9]{64}$/);assert.equal(JSON.stringify(verified).includes(otp),false);
 const result=b.reset(authorization);assert.equal(result.ok,true);assert.equal(result.data.token,undefined);
 const headers=b.sheets.passwordResets[0],row=b.sheets.passwordResets[1],credential=b.sheets.credentials.find(r=>r[1]==='e');
 assert.ok(row[headers.indexOf('resetAuthUsedAt')]);assert.ok(b.sheets.sessions[1][4]);assert.match(credential[3],/^\$2b\$12\$/);assert.equal(bcrypt.compareSync('New secure password 2026!',credential[3]),true);
 assert.equal(b.call('bootstrap').code,'UNAUTHENTICATED');assert.equal(b.reset(authorization).code,'INVALID_RESET_OTP');
 assert.equal(b.mail.filter(m=>m.subject==='TeamPulse - Your Password Was Reset').length,1);assert.equal(b.mail[1].body.includes('New secure password 2026!'),false);
 assert.equal(b.call('login',{email:'e@company.test',password},'').ok,false);assert.equal(b.call('login',{email:'e@company.test',password:'New secure password 2026!'},'').ok,true);
});

test('incorrect OTPs count toward a five-attempt limit and the fifth consumes the challenge',()=>{
 const b=recovery();b.issue();const headers=b.sheets.passwordResets[0],row=b.sheets.passwordResets[1];
 const actual=b.otpFromMail(),wrong=actual==='000000'?'000001':'000000';
 for(let attempt=1;attempt<=5;attempt++){assert.equal(b.verify(wrong).code,'INVALID_RESET_OTP');assert.equal(row[headers.indexOf('attempts')],attempt);}
 assert.ok(row[headers.indexOf('usedAt')]);assert.equal(b.verify(b.otpFromMail()).code,'INVALID_RESET_OTP');
});

test('OTP expiry, reset authorization expiry, account changes and inactive accounts are rejected',()=>{
 const b=recovery();b.issue();const headers=b.sheets.passwordResets[0],row=b.sheets.passwordResets[1];row[headers.indexOf('expires')]=new Date(Date.now()-1).toISOString();assert.equal(b.verify().code,'INVALID_RESET_OTP');
 const c=recovery();c.issue();const authorization=c.verify().data.resetAuthorization;c.sheets.passwordResets[1][headers.indexOf('resetAuthExpires')]=new Date(Date.now()-1).toISOString();assert.equal(c.reset(authorization).code,'INVALID_RESET_OTP');
 const d=recovery();d.issue();const auth=d.verify().data.resetAuthorization;d.sheets.credentials.find(r=>r[1]==='e')[3]='changed';assert.equal(d.reset(auth).code,'INVALID_RESET_OTP');
 const e=recovery();e.issue();e.sheets.employees.find(r=>r[0]==='e')[6]='Inactive';assert.equal(e.verify().code,'INVALID_RESET_OTP');
});

test('resending invalidates prior OTPs and authorizations; resend cooldown and account/global limits apply',()=>{
 const b=recovery();b.issue();const oldOtp=b.otpFromMail(),oldAuthorization=b.verify(oldOtp).data.resetAuthorization;allowResend(b);b.issue();const newOtp=b.otpFromMail();
 assert.notEqual(oldOtp,newOtp);assert.equal(b.verify(oldOtp).code,'INVALID_RESET_OTP');assert.equal(b.reset(oldAuthorization).code,'INVALID_RESET_OTP');assert.equal(b.verify(newOtp).ok,true);
 const c=recovery();for(let i=0;i<6;i++){c.issue();allowResend(c);}assert.equal(c.mail.filter(m=>m.subject==='TeamPulse - Password Reset OTP').length,5);
 const d=recovery();d.properties.RESET_REQUEST_GLOBAL=JSON.stringify({start:Date.now(),count:20,last:0});assert.equal(d.issue().ok,true);assert.equal(d.mail.length,0);
 const e=recovery();e.issue();e.properties.RESET_VERIFY_GLOBAL=JSON.stringify({start:Date.now(),count:100,last:0});assert.equal(e.verify().ok,false);
 const f=recovery();f.issue();const verified=f.verify(),wrong=f.reset('f'.repeat(64));assert.equal(wrong.code,'INVALID_RESET_OTP');assert.equal(f.reset(verified.data.resetAuthorization,'short').ok,false);
});

test('input policies and reset authorization are enforced without credential writes',()=>{
 const b=recovery();assert.equal(b.issue('not-email').ok,false);b.issue();const before=b.sheets.credentials.find(r=>r[1]==='e')[3],authorization=b.verify().data.resetAuthorization;
 assert.equal(b.call('resetPassword',{resetAuthorization:authorization,newPassword:'New secure password 2026!',confirmPassword:'different'},'').ok,false);
 assert.equal(b.sheets.credentials.find(r=>r[1]==='e')[3],before);
 for(const pass of ['short','a'.repeat(73),'😀'.repeat(19)])assert.equal(b.reset(authorization,pass).ok,false);
 assert.equal(b.call('resetPassword',{resetAuthorization:'',newPassword:'New secure password 2026!',confirmPassword:'New secure password 2026!'},'').ok,false);
});

test('mail delivery failures retain generic acknowledgements and invalidate unsent OTPs',()=>{
 for(const quota of [0,100]){const b=recovery();b.ctx.MailApp={getRemainingDailyQuota:()=>quota,sendEmail:()=>{throw Error('simulated mail failure');}};assert.equal(b.issue().ok,true);assert.ok(b.sheets.passwordResets[1][4]);assert.equal(b.mail.length,0);}
});

test('simultaneous verification and authorization reuse cannot reset twice',async()=>{
 const b=recovery();b.issue();const otp=b.otpFromMail(),results=await Promise.all([Promise.resolve().then(()=>b.verify(otp)),Promise.resolve().then(()=>b.verify(otp))]);
 assert.equal(results.filter(result=>result.ok).length,1);const auth=results.find(result=>result.ok).data.resetAuthorization;
 const resets=await Promise.all([Promise.resolve().then(()=>b.reset(auth)),Promise.resolve().then(()=>b.reset(auth))]);assert.equal(resets.filter(result=>result.ok).length,1);
});

test('recovery sheet migration appends OTP columns and preserves legacy rows and credentials',()=>{
 const b=recovery(),headers=b.sheets.passwordResets[0].slice(0,8),legacy=['legacy','e','old-hash','2030-01-01T00:00:00.000Z','','2026-01-01T00:00:00.000Z','credential-hash','email-hash'];
 b.sheets.passwordResets=[headers,legacy];const before=JSON.stringify([b.sheets.employees,b.sheets.credentials]);
 vm.runInContext('preparePasswordRecovery_();preparePasswordRecovery_();',b.ctx);
 assert.equal(b.sheets.passwordResets[1].slice(0,8).join('|'),legacy.join('|'));assert.equal(b.sheets.passwordResets[0].length,14);
 assert.equal(JSON.stringify([b.sheets.employees,b.sheets.credentials]),before);
});

test('recovery route no longer reads reset-link fragments and renders the OTP request flow',async t=>{
 const main=fs.readFileSync('src/main.jsx','utf8');assert.match(main,/PasswordRecovery onBack/);assert.doesNotMatch(main,/recoveryToken|location\.hash/);
 const config=JSON.parse(fs.readFileSync('vercel.json','utf8'));assert.ok(config.rewrites.some(r=>r.source==='/reset-password'&&r.destination==='/index.html'));
 const login=fs.readFileSync('src/pages/Login.jsx','utf8');assert.match(login,/Forgot password\?/);assert.doesNotMatch(login,/result\.exists/);
 const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server'),{createServer}=await import('vite');
 globalThis.sessionStorage={getItem:()=>null};const server=await createServer({server:{middlewareMode:true},appType:'custom'});t.after(async()=>{await server.close();delete globalThis.sessionStorage;});
 const {default:Screen}=await server.ssrLoadModule('/src/pages/PasswordRecovery.jsx');
 const markup=renderToStaticMarkup(React.createElement(Screen,{email:'user@example.test',onBack(){}}));
 assert.match(markup,/user@example\.test/);assert.match(markup,/Send reset code/);assert.match(markup,/Forgot your password/);assert.doesNotMatch(markup,/reset link/i);
});

test('recovery diagnostics do not contain submitted OTPs, authorization or passwords',()=>{
 const b=recovery(),logs=[];b.ctx.console.error=text=>logs.push(text);b.issue();const otp=b.otpFromMail(),verification=b.verify(otp),authorization=verification.data.resetAuthorization;
 assert.equal(b.reset(authorization,'short').ok,false);
 assert.equal(JSON.stringify(logs).includes(otp),false);assert.equal(JSON.stringify(logs).includes(authorization),false);assert.equal(JSON.stringify(logs).includes('short'),false);
});
