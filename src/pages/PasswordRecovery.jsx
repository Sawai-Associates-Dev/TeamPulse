import React,{useEffect,useState} from 'react';
import {request,setSession} from '../data/client.js';
import logo from '../assets/sawai-logo.png?inline';

const genericRequestMessage='If an eligible account matches this email, a 6-digit password reset code will be sent. Check your inbox and spam folder.';

export default function PasswordRecovery({email:initialEmail='',onBack}){
 const [email,setEmail]=useState(initialEmail),[otp,setOtp]=useState(''),[resetAuthorization,setResetAuthorization]=useState(''),[step,setStep]=useState('request'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[cooldown,setCooldown]=useState(0),[done,setDone]=useState(false);
 useEffect(()=>{if(!cooldown)return;const timer=setTimeout(()=>setCooldown(value=>Math.max(0,value-1)),1000);return()=>clearTimeout(timer);},[cooldown]);
 useEffect(()=>{if(!done||typeof onBack!=='function')return;const timer=setTimeout(onBack,3500);return()=>clearTimeout(timer);},[done,onBack]);
 async function sendCode(event){
  event?.preventDefault();if(busy||cooldown>0)return;setBusy(true);setError('');setNotice('');
  try{const normalized=email.trim().toLowerCase();const result=await request('requestPasswordReset',{email:normalized});setEmail(normalized);setOtp('');setStep('verify');setCooldown(60);setNotice(result.message||genericRequestMessage);}
  catch(err){setError(err.message);}
  finally{setBusy(false);}
 }
 async function verifyCode(event){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
  try{const result=await request('verifyPasswordReset',{email,otp});setResetAuthorization(result.resetAuthorization);setOtp('');setStep('password');setNotice(result.message);}
  catch(err){setError(err.message);}
  finally{setBusy(false);}
 }
 async function resetPassword(event){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
  const values=Object.fromEntries(new FormData(event.currentTarget));
  try{
   if(values.newPassword!==values.confirmPassword)throw Error('Passwords do not match.');
   if(values.newPassword.length<12||new TextEncoder().encode(values.newPassword).length>72)throw Error('Password must contain at least 12 characters and at most 72 UTF-8 bytes.');
   const result=await request('resetPassword',{resetAuthorization,newPassword:values.newPassword,confirmPassword:values.confirmPassword});
   setSession('');setResetAuthorization('');setNotice(result.message);setDone(true);setStep('done');
  }catch(err){setError(err.message);}
  finally{setBusy(false);}
 }
 const title=step==='request'?'Forgot your password?':step==='verify'?'Verify your code':step==='password'?'Choose a new password':'Password reset complete';
 const description=step==='request'?'Enter your registered email and we’ll send you a one-time reset code.':step==='verify'?'Enter the 6-digit code sent to your registered email.':step==='password'?'Your code is verified. Choose a new TeamPulse password.':'Your password was updated successfully.';
 return <div className="recoverypage"><section className="authbox"><img className="login-logo" src={logo} alt="Sawai Associates"/><div className="eyebrow">TEAMPULSE ACCOUNT RECOVERY</div><h2>{title}</h2><p>{description}</p> {step!=='request'&&step!=='done'&&<div className="selectedemail"><span>{email}</span>{step==='verify'&&<button type="button" className="textbtn" disabled={busy} onClick={()=>{setStep('request');setOtp('');setCooldown(0);setError('');setNotice('');}}>Change email</button>}</div>}{error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="authsuccess" role="status">{notice}</div>}
 {step==='request'&&<form onSubmit={sendCode}><label>Email address<input autoFocus type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)}/></label><button className="primary" disabled={busy}>{busy?'Please wait...':'Send reset code'}</button></form>}
 {step==='verify'&&<><form onSubmit={verifyCode}><label>6-digit verification code<input autoFocus inputMode="numeric" autoComplete="one-time-code" type="text" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={event=>setOtp(event.target.value.replace(/\D/g,'').slice(0,6))} placeholder="000000"/></label><p className="authhint">The code expires in 5 minutes. You have up to 5 verification attempts.</p><button className="primary" disabled={busy||otp.length!==6}>{busy?'Verifying...':'Verify code'}</button></form><button type="button" className="textbtn" disabled={busy||cooldown>0} onClick={sendCode}>{cooldown?'Resend code in '+cooldown+'s':'Resend code'}</button></>}
 {step==='password'&&<form onSubmit={resetPassword}><label>New password<input autoFocus name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={72}/></label><label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={72}/></label><p className="authhint">At least 12 characters and no more than 72 UTF-8 bytes.</p><button className="primary" disabled={busy}>{busy?'Saving...':'Save new password'}</button></form>}
 {step==='done'&&<p className="authhint">Returning to sign-in. You will not be signed in automatically.</p>}
 <button type="button" className="textbtn" disabled={busy} onClick={onBack}>{step==='done'?'Return to sign-in':'Back to sign-in'}</button></section></div>;
}
