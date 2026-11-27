import useMessageAlerts from './hooks/useMessageAlerts.js';
import WorkModeDialog from './components/WorkModeDialog.jsx';
import DailyWorkReport from './pages/DailyWorkReport.jsx';
import LeaveEditor from './components/LeaveEditor.jsx';
import {usePreferences} from './components/PreferencesProvider.jsx';
import PreferencesControls from './components/PreferencesControls.jsx';
import TaskAttachments from './components/TaskAttachments.jsx';
import {taskStatuses,taskStatus,completedTask} from './utils/tasks.js';
import RecordActions from './components/RecordActions.jsx';
import RecordEditor from './components/RecordEditor.jsx';
import NotificationCenter from './components/NotificationCenter.jsx';
import {departments} from './data/departments.js';
import Overview from './pages/Overview.jsx';
import Tasks from './pages/Tasks.jsx';
import Messages from './pages/Messages.jsx';
import Employees from './pages/Employees.jsx';
import Projects from './pages/Projects.jsx';
import Attendance from './pages/Attendance.jsx';
import LeaveRequests from './pages/LeaveRequests.jsx';
import LeaveReport from './pages/LeaveReport.jsx';
import Announcements from './pages/Announcements.jsx';
import SettingsPage from './pages/Settings.jsx';
import {time} from './utils/format.js';
import useAttendanceRefresh from './hooks/useAttendanceRefresh.js';
import {attendanceForDay,indiaDate,mergeAttendance} from './utils/attendance.js';
import React,{useState,useEffect,useRef} from 'react';

import{LayoutDashboard,ClipboardList,MessageCircle,Users,FolderKanban,CheckSquare,Clock,CalendarDays,Megaphone,Settings,Search,Plus,ArrowUpRight,ChevronRight,LogOut,Menu,Activity,Check,X,AlertTriangle}from'lucide-react';
import{emptyData,today,hasSession,setSession,request}from'./data/client.js';
import sawaiLogo from './assets/sawai-logo.png?inline';
import {captureLocation,locationMessage} from './utils/location.js';
import Login from './pages/Login.jsx';
const sections=[['Overview',LayoutDashboard],['Employees',Users],['Messages',MessageCircle],['Projects',FolderKanban],['Tasks',CheckSquare],['Attendance',Clock],['Daily Work Report',ClipboardList],['Leave requests',CalendarDays],['Leave Report',ClipboardList],['Announcements',Megaphone],['Settings',Settings]];
const pageRoutes = {
 Overview:'/dashboard', Employees:'/employees', Messages:'/messages',
 Projects:'/projects', Tasks:'/tasks', Attendance:'/attendance',
 'Daily Work Report':'/daily-work-report', 'Leave requests':'/leave-requests',
 'Leave Report':'/leave-report',
 Announcements:'/announcements', Settings:'/settings'
};
function getPageFromUrl(){
 const path=window.location.pathname.replace(/\/$/,'');
 return Object.keys(pageRoutes).find(page=>pageRoutes[page]===path)||'Overview';
}
export default function App(){
 const {t:translate,language}=usePreferences();
 const[db,setDb]=useState(emptyData),[user,setUser]=useState(null),[page,setPageState]=useState(getPageFromUrl),[search,setSearch]=useState(''),[modal,setModal]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[mobile,setMobile]=useState(false),[notice,setNotice]=useState(''),[loading,setLoading]=useState(hasSession);
 const settingsDirty=useRef(false);
 const[settingsLeaveOpen,setSettingsLeaveOpen]=useState(false);
 const settingsLeaveAction=useRef(null),settingsLeaveStay=useRef(null);
 useEffect(()=>{function onSettingsDirty(event){settingsDirty.current=event.detail;}window.addEventListener('teampulse-settings-dirty',onSettingsDirty);return()=>window.removeEventListener('teampulse-settings-dirty',onSettingsDirty);},[]);
 function requestSettingsLeave(onLeave,onStay=()=>{}){if(page!=='Settings'||!settingsDirty.current){onLeave();return true;}settingsLeaveAction.current=onLeave;settingsLeaveStay.current=onStay;setSettingsLeaveOpen(true);return false;}
 function stayOnSettings(){const onStay=settingsLeaveStay.current;settingsLeaveAction.current=null;settingsLeaveStay.current=null;setSettingsLeaveOpen(false);onStay?.();}
 function discardSettingsAndLeave(){const onLeave=settingsLeaveAction.current;settingsLeaveAction.current=null;settingsLeaveStay.current=null;settingsDirty.current=false;setSettingsLeaveOpen(false);onLeave?.();}
 function setPage(nextPage){
  const path=pageRoutes[nextPage];
  if(!path)return;
  const navigate=()=>{if(window.location.pathname!==path)window.history.pushState(null,'',path);setPageState(nextPage);};
  if(page!==nextPage)return requestSettingsLeave(navigate);
  navigate();
  return true;
 }
 useEffect(()=>{
  function onPopState(){const nextPage=getPageFromUrl();if(page!==nextPage&&page==='Settings'&&settingsDirty.current){requestSettingsLeave(()=>{setPageState(nextPage);setSearch('');setMobile(false);},()=>window.history.pushState(null,'',pageRoutes[page]));return;}setPageState(nextPage);setSearch('');setMobile(false);}
  window.addEventListener('popstate',onPopState);
  return ()=>window.removeEventListener('popstate',onPopState);
 },[page]);
 useEffect(()=>{
  function beforeUnload(event){if(page==='Settings'&&settingsDirty.current){event.preventDefault();event.returnValue='';}}
  window.addEventListener('beforeunload',beforeUnload);
  return ()=>window.removeEventListener('beforeunload',beforeUnload);
 },[page]);
 const messageAlerts=useMessageAlerts(user?.id);
 const [messagePeer,setMessagePeer]=useState(null);
 function openMessage(person){setMessagePeer(person);setPage('Messages');setSearch('');setMobile(false);messageAlerts.dismiss();}
 const operation=useRef(false);const[location,setLocation]=useState(null),[punchStage,setPunchStage]=useState('');
 const attendanceRead=useRef(0);const syncingAttendance=useRef(false);const[syncedAt,setSyncedAt]=useState(''),[syncError,setSyncError]=useState('');
 const epoch=useRef(0);const[accessEvents,setAccessEvents]=useState([]);
 const [attendanceDate,setAttendanceDate]=useState(today);
 const [punchSuccess,setPunchSuccess]=useState(null);
 const [choosingWorkMode,setChoosingWorkMode]=useState(false);
 const [editing,setEditing]=useState(null);
 const [notificationTarget,setNotificationTarget]=useState(null);
 function openNotification(page,target){if(target.collection==='messages'){openMessage({id:target.record.senderId,name:db.employeeDirectory?.find(p=>p.id===target.record.senderId)?.name||'Team member',status:'Active'});return;}setPage(target.collection==='employees'&&!['Admin','HR'].includes(user.role)?'Settings':page);setSearch(target.collection==='tasks'?target.record.title:'');setMobile(false);setNotificationTarget(target);}
 function openEditor(collection,record=null){setError('');setEditing({collection,record});}
 const role=user?.role||'Employee';
 const sectionLabel=name=>name==='Leave requests'?'Leave / WFH requests':name==='Employees'&&!['Admin','HR'].includes(role)?'Teammates':name;
 function fail(e){setError(e.message);setBusy(false);if(e.code==='UNAUTHENTICATED'){epoch.current++;setModal(null);setNotice('');setAccessEvents([]);setUser(null);setDb(emptyData());}}
 async function load(){if(operation.current)return;const version=epoch.current;const attendanceVersion=attendanceRead.current;try{const r=await request('bootstrap');if(version!==epoch.current)return;setDb(previous=>({...r.db,attendance:attendanceVersion===attendanceRead.current?mergeAttendance(previous.attendance,r.db.attendance):previous.attendance}));setUser(r.user);setError('');}catch(e){if(version===epoch.current)fail(e);}finally{setLoading(false);}}
 async function syncAttendance(){if(operation.current||syncingAttendance.current||!hasSession())return;syncingAttendance.current=true;const version=epoch.current;try{const r=await request('attendanceSnapshot');if(version!==epoch.current)return;attendanceRead.current++;setDb(previous=>({...previous,attendance:mergeAttendance(previous.attendance,r.attendance),teamPresence:r.teamPresence||previous.teamPresence,employeeDirectory:r.employeeDirectory||previous.employeeDirectory}));setAccessEvents(r.events);setSyncedAt(r.syncedAt);setSyncError('');}catch(e){if(version===epoch.current){if(e.code==='UNAUTHENTICATED')fail(e);else setSyncError(e.message==='Unknown action.'?'Attendance sync needs the updated Apps Script Code.gs deployment.':e.message);}}finally{syncingAttendance.current=false;}}
 useAttendanceRefresh(user?.id,syncAttendance);
 useEffect(()=>{setMessagePeer(null);setEditing(null);setNotificationTarget(null);setLocation(null);setPunchSuccess(null);setChoosingWorkMode(false);setPunchStage('');setSyncedAt('');setSyncError('');setAccessEvents([]);},[user?.id]);
 useEffect(()=>{try{localStorage.removeItem('teampulse-demo-v1');}catch{}if(hasSession())load();},[]);
 useEffect(()=>{if(!user)return;const timer=setInterval(()=>{if(document.visibilityState!=='hidden')load();},60000);return()=>clearInterval(timer);},[user?.id]);
 useEffect(()=>{
  if(!user)return;
  let activityPending=false,inFlight=false,lastSignal=0;
  async function sendActivity(){
   if(!activityPending||inFlight||document.visibilityState==='hidden'||!hasSession())return;
   activityPending=false;inFlight=true;
   try{await request('sessionActivity');}
   catch(e){activityPending=true;fail(e);}
   finally{inFlight=false;}
  }
  function markActivity(){
   const now=Date.now();
   if(now-lastSignal<30000)return;
   lastSignal=now;activityPending=true;
   sendActivity();
  }
  function visibilityChanged(){if(document.visibilityState==='visible')sendActivity();}
  const timer=setInterval(sendActivity,60000);
  for(const name of ['pointerdown','pointermove','keydown','scroll','touchstart','input'])document.addEventListener(name,markActivity,{passive:true});
  document.addEventListener('visibilitychange',visibilityChanged);
  return()=>{
   clearInterval(timer);
   for(const name of ['pointerdown','pointermove','keydown','scroll','touchstart','input'])document.removeEventListener(name,markActivity);
   document.removeEventListener('visibilitychange',visibilityChanged);
  };
 },[user?.id]);
 async function logout(){const proceed=async()=>{setBusy(true);epoch.current++;let message='';try{await request('logout');}catch(e){if(e.code!=='UNAUTHENTICATED')message='Signed out on this device. Server logout could not be confirmed; the session expires automatically.';}finally{setSession('');setUser(null);setDb(emptyData());setPage('Overview');setModal(null);setSearch('');setMobile(false);setNotice('');setAccessEvents([]);setError(message);setBusy(false);}};requestSettingsLeave(proceed);}
 async function changePassword(e){e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));if(values.newPassword!==values.confirmPassword){setError('Passwords do not match.');return false;}setBusy(true);try{await request('changePassword',values);setSession('');setUser(null);setDb(emptyData());setError('Password changed. Please log in again.');return true;}catch(err){fail(err);return false;}finally{setBusy(false);}}
 const me=user;const admin=['Admin','HR'].includes(role),lead=admin||role==='Team Leader';const employee=id=>db.employees.find(x=>x.id===id)?.name||db.teamPresence?.find(x=>x.id===id)?.name||translate('Unassigned');const initials=n=>(n||'Team Pulse').split(' ').map(x=>x[0]).slice(0,2).join('');
 const tasks=db.tasks,projects=db.projects,leaves=db.leaves,attendance=db.attendance;const currentAttendance=attendanceForDay(attendance,me?.id);const open=tasks.filter(task=>!completedTask(task));const filtered=rows=>rows.filter(r=>Object.values(r).join(' ').toLowerCase().includes(search.toLowerCase()));
 async function mutate(action,payload,workModeConfirmed=false){if(operation.current)return;if(action==='attendance'&&payload.kind==='in'&&!workModeConfirmed){setChoosingWorkMode(true);return false;}operation.current=true;const version=++epoch.current;setBusy(true);setError('');try{if(action==='attendance'){setPunchStage('Getting location... Allow browser location access and keep this page open.');const point=await captureLocation({precise:true});setLocation(point);if(point.status!=='captured')throw new Error(locationMessage(point)+' Punch was not saved. Allow location and try again.');const backend=await request('bootstrap');if(backend.attendanceLocationVersion!==1)throw new Error('Attendance backend update required. Deploy the latest deployment/Code.gs and deployment/Index.html as a new Apps Script version, then reload. Punch was not saved.');payload={...payload,location:point,requireLocation:true,compact:true,attendanceId:currentAttendance?.id};setPunchStage('Saving punch...');}if(version!==epoch.current)return;const r=await request(action,payload);if(version!==epoch.current)return;if(action==='updateProfile'&&payload.photo!==undefined&&r.user?.photo!==payload.photo)throw new Error('The server did not confirm the saved photo. Deploy the latest Code.gs and Index.html, then try again.');if(r.attendance){attendanceRead.current++;setDb(previous=>({...previous,attendance:mergeAttendance(previous.attendance,[...previous.attendance.filter(a=>String(a.id)!==String(r.attendance.id)),r.attendance]).map(a=>payload.kind==='out'&&r.closedAttendanceIds?.some(id=>String(id)===String(a.id))&&a.checkIn&&!a.checkOut?{...a,checkOut:r.attendance.checkOut}:a)}));if(r.event)setAccessEvents(previous=>[r.event,...previous.filter(e=>e.id!==r.event.id)]);setSyncedAt(new Date().toISOString());setSyncError('');}else if(r.db){if(payload.collection==='attendance')attendanceRead.current++;setDb(previous=>({...r.db,attendance:payload.collection==='attendance'?r.db.attendance:mergeAttendance(previous.attendance,r.db.attendance)}));}else throw new Error('The server did not confirm the saved record. Refresh attendance and try again.');if(r.user)setUser(r.user);setModal(null);if(action==='attendance')setPunchSuccess({kind:payload.kind,time:payload.kind==='in'?r.attendance.checkIn:r.attendance.checkOut});setNotice(action==='attendance'?'':action==='updateProfile'&&payload.photo!==undefined?(payload.photo?'Profile photo uploaded successfully':'Profile photo removed successfully'):action==='deleteEmployeeAccount'?'Employee account permanently deleted':action==='saveLeavePolicy'?'Leave settings saved':action==='assignDepartments'?'Department assignments saved':action==='updateRecord'?'Updated successfully':action==='deleteRecord'?'Deleted successfully':action==='createAttendance'?'Attendance saved':action==='editLeave'?'Leave request updated':action==='deleteLeave'?'Leave request deleted':action==='deleteAnnouncement'?'Announcement deleted':action==='deleteProject'?'Project deleted':action==='deleteEmployee'?'Employee deleted':'Saved successfully');setTimeout(()=>setNotice(''),3500);return true;}catch(e){if(version===epoch.current)fail(e);return false;}finally{operation.current=false;if(version===epoch.current){setBusy(false);setPunchStage('');if(action==='attendance')syncAttendance();}}}
 function createForm(e){e.preventDefault();const r=Object.fromEntries(new FormData(e.target));if(modal==='leaves'&&r.end<r.start){setError('End date must be on or after start date.');return;}mutate('create',{collection:modal,record:r});}
 const badge=s=><span className={'badge '+(s==='Completed'||s==='Done'||s==='Approved'||s==='Active'?'green':s==='Urgent'||s==='Blocked'||s==='Rejected'||s==='High'||s==='Inactive'?'pink':s==='Pending'||s==='In progress'?'amber':'blue')}>{translate(s)}</span>;
 const taskRows=rows=>rows.filter(t=>(Object.values(t).join(' ')+' '+(db.projects.find(p=>p.id===t.projectId)?.name||'')+' '+employee(t.assignee)).toLowerCase().includes(search.toLowerCase()));
 const taskTable=rows=><div className="tablewrap"><table><thead><tr><th>{translate("Task / Project")}</th><th>{translate("Assignee")}</th><th>{translate("Due date")}</th><th>{translate("Priority")}</th><th>{translate("Status")}</th>{lead&&<th>{translate("Actions")}</th>}</tr></thead><tbody>{taskRows(rows).map(t=><tr key={t.id}><td><strong>{t.title}</strong><small>{db.projects.find(p=>p.id===t.projectId)?.name||translate('No project')}</small>{t.description&&<p className="taskdescription">{t.description}</p>}<TaskAttachments task={t}/></td><td><span className="person"><i className="useravatar">{(db.employeeDirectory||db.employees).find(e=>e.id===t.assignee)?.photo?<img src={(db.employeeDirectory||db.employees).find(e=>e.id===t.assignee).photo} alt={employee(t.assignee)}/>:initials(employee(t.assignee))}</i>{employee(t.assignee)}</span></td><td>{t.due?indiaDate(t.due):translate('No due date')}</td><td>{badge(t.priority)}</td><td><select aria-label={'Status for '+t.title} value={taskStatus(t.status)} disabled={busy} onChange={e=>mutate('taskStatus',{id:t.id,status:e.target.value})}>{taskStatuses.map(s=><option key={s} value={s}>{translate(s)}</option>)}</select></td>{lead&&<td><RecordActions collection="tasks" record={t} user={me} db={db} onEdit={openEditor} mutate={mutate} busy={busy} allowDelete/></td>}</tr>)}</tbody></table>{!taskRows(rows).length&&<div className="empty">{translate("No tasks found. Your next step starts here.")}</div>}</div>;
 const field=(label,name,type='text',opts)=><label>{translate(label)}{opts?<select name={name} required>{opts.map(([v,l])=><option value={v} key={v}>{['department','status','priority','role','type'].includes(name)?translate(l):l}</option>)}</select>:<input name={name} type={type} required maxLength={type==='text'?500:undefined}/>}</label>;
 if(loading)return <div className="connection"><img src={sawaiLogo} alt="Sawai Associates" className="login-logo"/><h1>{translate("Connecting to TeamPulse")}</h1><p>{translate("Loading your saved workspace...")}</p></div>;
 if(!user)return <Login onLogin={r=>{epoch.current++;setPage(getPageFromUrl());setModal(null);setNotice('');setSession(r.token);setUser(r.user);setDb(r.db);setError('');}} initialError={error}/>;
return <div className="app"><aside className={mobile?'sidebar show':'sidebar'}><a className="brand" href="/dashboard" onClick={e=>{e.preventDefault();setPage('Overview');}}><img className="sawai-brand-logo" src={sawaiLogo} alt="Sawai Associates logo"/><span>Team<span className="pinktext">Pulse</span><small>SAWAI ASSOCIATES</small></span></a><div className="sidebar-scroll"><div className="workspace"><span className="workspaceicon"><img src={sawaiLogo} alt=""/></span><div>{translate("Sawai workspace")}<small>{translate("People. Progress. Together.")}</small></div><ChevronRight size={15}/></div><div className="navlabel">{translate("WORKSPACE")}</div><nav>{sections.map(([n,Icon])=><button key={n} className={page===n?'active':''} onClick={()=>{setPage(n);setSearch('');setMobile(false)}}><Icon size={19}/>{translate(sectionLabel(n))}{n==='Messages'&&messageAlerts.unread>0&&<em aria-label={messageAlerts.unread+' unread messages'}>{messageAlerts.unread>99?'99+':messageAlerts.unread}</em>}{n==='Leave requests'&&leaves.some(l=>l.status==='Pending')&&<em>{leaves.filter(l=>l.status==='Pending').length}</em>}</button>)}</nav><div className="sidebottom"><span className="smallcaps">{translate("BETTER WORK, EVERY DAY")}</span><p>{translate("A little clarity.")}<br/>{translate("A lot of possibility.")}</p><span className="sidepill"><span/>{translate("Workspace connected")}</span></div></div><div className="profile"><i className="useravatar">{me?.photo?<img src={me.photo} alt={me.name}/>:initials(me?.name)}</i><div>{me?.name||'Connecting…'}<small>{translate(role)}</small></div><button className="logout" aria-label={translate("Log out")} title={translate("Log out")} onClick={logout} disabled={busy}><LogOut size={17}/></button></div></aside><div className="main">{messageAlerts.popup&&<div className="messagealert" role="status"><button onClick={()=>openMessage(messageAlerts.popup.person||{id:messageAlerts.popup.message.senderId,name:'Team member',status:'Active'})}><MessageCircle size={22}/><span><strong>New message from {messageAlerts.popup.person?.name||'a team member'}</strong><small>{messageAlerts.popup.message.body}</small><b>Open conversation</b></span></button><button aria-label="Dismiss message notification" onClick={messageAlerts.dismiss}><X size={16}/></button></div>}<header><button className="mobiletoggle" aria-label={translate("Toggle menu")} onClick={()=>setMobile(!mobile)}><Menu/></button><div className="breadcrumb">{translate("Workspace")}<ChevronRight size={13}/><b>{translate(sectionLabel(page))}</b></div><div className="headright"><PreferencesControls/><NotificationCenter key={user.id} db={db} user={user} navigate={openNotification}/><span className="today">{new Date().toLocaleDateString(language==='hi'?'hi-IN':'en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})}</span><i className="useravatar">{me?.photo?<img src={me.photo} alt={me.name}/>:initials(me?.name)}</i></div></header><main>{choosingWorkMode&&<WorkModeDialog onClose={()=>setChoosingWorkMode(false)} onConfirm={workMode=>{setChoosingWorkMode(false);mutate('attendance',{kind:'in',workMode},true);}}/>}{punchSuccess&&<div className="modalback" onClick={()=>setPunchSuccess(null)}><section className="punchsuccess" role="dialog" aria-modal="true" aria-labelledby="punch-success-title" onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')setPunchSuccess(null);}}><span className="punchsuccessicon"><Check size={30}/></span><h2 id="punch-success-title">{translate(punchSuccess.kind==='in'?'Successfully punched in!':'Successfully punched out!')}</h2><p>{new Date(punchSuccess.time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} (IST)</p><p>{translate("Your time and location are saved.")}</p><button autoFocus className="primary" onClick={()=>setPunchSuccess(null)}>{translate("Done")}</button></section></div>}{error&&<div className="error" role="alert">{translate(error)}<button aria-label={translate("Dismiss error")} onClick={()=>setError('')}><X size={16}/></button></div>}{notice&&<div className="toast" role="status"><Check size={17}/>{translate(notice)}</div>}<div className="pagetitle"><div><div className="eyebrow">{translate("YOUR WORKSPACE, IN SYNC")}</div><h1>{page==='Overview'?translate('Good to see you, {name}.',{name:me?.name?.split(' ')[0]||''}):translate(sectionLabel(page))}</h1><p>{translate(page==='Overview'?"Here's how your people and projects are moving today.":'A clearer view of your team’s everyday work.')}</p></div>{(['Employees','Projects','Tasks','Leave requests','Announcements'].includes(page))&&((['Employees','Announcements'].includes(page)?admin:page==='Projects'||page==='Tasks'?lead:true))&&<button className="primary" disabled={busy} onClick={()=>page==='Tasks'?openEditor('tasks'):setModal({'Employees':'employees','Projects':'projects','Tasks':'tasks','Leave requests':'leaves','Announcements':'announcements'}[page])}><Plus size={17}/> {translate(page==='Leave requests'?'Request leave / WFH':'Add '+({'Employees':'employee','Projects':'project','Tasks':'task','Announcements':'announcement'}[page]))}</button>}</div>
{page==='Overview'&&<Overview admin={admin} lead={lead} db={db} me={me} role={role} tasks={tasks} projects={projects} leaves={leaves} attendance={attendance} open={open} currentAttendance={currentAttendance} employee={employee} taskTable={taskTable} mutate={mutate} busy={busy} location={location} punchStage={punchStage} accessEvents={accessEvents} setPage={setPage}/>}

{page==='Messages'&&<Messages key={me.id} me={me} selectedPeer={messagePeer} onSelectPeer={setMessagePeer}/>}
{page==='Tasks'&&<Tasks tasks={tasks} search={search} setSearch={setSearch} taskTable={taskTable}/>}
{page==='Employees'&&<Employees onEdit={openEditor} admin={admin} db={db} me={me} role={role} search={search} setSearch={setSearch} filtered={filtered} employee={employee} initials={initials} badge={badge} mutate={mutate} busy={busy}/>}
{page==='Projects'&&<Projects onEdit={openEditor} me={me} role={role} db={db} admin={admin} tasks={tasks} projects={projects} search={search} setSearch={setSearch} filtered={filtered} employee={employee} badge={badge} mutate={mutate} busy={busy} setPage={setPage}/>}
{page==='Attendance'&&<Attendance onEdit={openEditor} db={db} employees={db.employees} syncAttendance={syncAttendance} me={me} role={role} attendance={attendance} currentAttendance={currentAttendance} employee={employee} mutate={mutate} busy={busy} location={location} punchStage={punchStage} syncedAt={syncedAt} accessEvents={accessEvents} attendanceDate={attendanceDate} setAttendanceDate={setAttendanceDate}/>}
{page==='Leave requests'&&<LeaveRequests db={db} error={error} me={me} admin={admin} leaves={leaves} employee={employee} badge={badge} mutate={mutate} busy={busy}/>}
{page==='Leave Report'&&<LeaveReport role={role}/>}
{page==='Announcements'&&<Announcements onEdit={openEditor} me={me} admin={admin} db={db} mutate={mutate} busy={busy}/>}
{page==='Daily Work Report'&&<DailyWorkReport key={me.id} me={me}/>}
{page==='Settings'&&<SettingsPage admin={admin} db={db} me={me} role={role} initials={initials} mutate={mutate} busy={busy} changePassword={changePassword} load={load} setBusy={setBusy} setNotice={setNotice} fail={fail}/>}
{settingsLeaveOpen&&<div className="settingsleave-backdrop"><section className="settingsleave-modal" role="dialog" aria-modal="true" aria-labelledby="settingsleave-title" aria-describedby="settingsleave-message" onKeyDown={e=>{if(e.key==='Escape')stayOnSettings();}}><span className="settingsleave-icon"><AlertTriangle size={23}/></span><h2 id="settingsleave-title">Unsaved changes</h2><p id="settingsleave-message">You have unsaved changes. Are you sure you want to leave without saving?</p><div className="settingsleave-actions"><button type="button" className="settingsleave-stay" autoFocus onClick={stayOnSettings}>Stay on page</button><button type="button" className="settingsleave-discard" onClick={discardSettingsAndLeave}>Discard &amp; Leave</button></div></section></div>}
{notificationTarget&&<div className="modalback" onClick={()=>setNotificationTarget(null)}><section className="modal" role="dialog" aria-modal="true" aria-label="Notification item" onClick={e=>e.stopPropagation()}><div className="panelhead"><h3>{notificationTarget.record.title||notificationTarget.record.projectName||notificationTarget.record.name||(notificationTarget.collection==='reportReminder'?'Daily report reminder':'Leave / WFH request')}</h3><button aria-label="Close item" onClick={()=>setNotificationTarget(null)}><X size={18}/></button></div>{Object.entries(notificationTarget.record).filter(([key,value])=>value&&!['id','employeeId','photo','reportId','projectId','assignee','owner','managerId','reportingManagerId','attachments'].includes(key)).map(([key,value])=><p key={key} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}><strong>{key.replace(/([A-Z])/g,' $1')}: </strong>{String(value)}</p>)}<button onClick={()=>setNotificationTarget(null)}>Continue on this page</button></section></div>}<footer><span>© {new Date().getFullYear()} Sawai Associates · TeamPulse</span><span>{translate("Built for people. Designed for progress.")}</span></footer></main></div>{editing&&<RecordEditor key={editing.collection+String(editing.record?.id)} {...editing} db={db} user={user} busy={busy} error={error} mutate={mutate} onClose={()=>setEditing(null)}/>} {modal==='leaves'&&<LeaveEditor user={user} db={db} busy={busy} error={error} mutate={mutate} onClose={()=>setModal(null)}/>} {modal&&modal!=='leaves'&&<div className="modalback" onClick={e=>{if(e.target===e.currentTarget&&!busy)setModal(null)}}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="panelhead"><h3 id="dialog-title">{translate(modal==='leaves'?'Request leave':'Add '+modal.replace(/s$/,''))}</h3><button aria-label={translate("Close dialog")} disabled={busy} onClick={()=>setModal(null)}><X size={18}/></button></div><form onSubmit={createForm}>{error&&<p className="error" role="alert">{translate(error)}</p>}{modal==='employees'&&<>{field('Full name','name')}{field('Work email','email','email')}{field('Designation','designation')}{field('Department','department','',departments.map(department=>[department,department]))}{field('Role','role','', (role==='Admin'?['Employee','Team Leader','HR','Admin']:['Employee','Team Leader']).map(x=>[x,x]))}</>}{modal==='projects'&&<>{field('Project name','name')}{field('Description','description')}{field('Department','department','',departments.map(department=>[department,department]))}{field('Owner','owner','',db.employees.filter(e=>e.status==='Active'&&['Admin','Team Leader'].includes(e.role)&&(admin||e.id===me.id)).map(e=>[e.id,e.name]))}{field('Due date','due','date')}{field('Status','status','',['Planning','In progress','Completed'].map(x=>[x,x]))}</>}{modal==='announcements'&&<>{field('Title','title')}{field('Message','message')}</>}<button className="primary" disabled={busy||!me}>{translate(busy?'Saving…':'Save '+(modal==='leaves'?'request':'record'))}</button></form></section></div>}</div>}
