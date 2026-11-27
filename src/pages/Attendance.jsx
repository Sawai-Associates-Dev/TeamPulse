import {shiftMinutes,shiftDay,hoursLabel,dailyShiftTotal} from '../utils/workingHours.js';
import {usePreferences} from '../components/PreferencesProvider.jsx';
import RecordActions from '../components/RecordActions.jsx';
import React,{useState,useEffect} from 'react';
import {filterAttendance,downloadAttendance} from '../utils/attendanceExport.js';
import {indiaDate,eventForPunch,attendanceStatus} from '../utils/attendance.js';import {today} from '../data/client.js';
import {time} from '../utils/format.js';
import Records from '../components/Records.jsx';
import PunchLocation from '../components/PunchLocation.jsx';

import {locationMessage} from '../utils/location.js';
export default function Attendance({me,role,employees=[],attendance,currentAttendance,employee,mutate,busy,location,punchStage,syncedAt,syncAttendance,accessEvents,attendanceDate,setAttendanceDate,onEdit,db}){
 const {t,language}=usePreferences();
 const [employeeId,setEmployeeId]=useState(''),[exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
 const [fromDate,setFromDate]=useState(attendanceDate),[toDate,setToDate]=useState(attendanceDate);
 const [now,setNow]=useState(Date.now);useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(timer);},[]);
 const displayRows=()=>{const totals=new Map();return rows.map(row=>{const day=shiftDay(row.date),key=JSON.stringify([String(row.employeeId),day]);if(!totals.has(key))totals.set(key,dailyShiftTotal(attendance,row.employeeId,day,now));const total=totals.get(key);return {...row,status:attendanceStatus(row.checkIn),workedHours:hoursLabel(shiftMinutes([row],row.employeeId,day,now)),dailyHours:total.complete?hoursLabel(total.minutes):'Awaiting punch-out'};});};
 const invalidRange=!!(fromDate&&toDate&&fromDate>toDate);
 function chooseRange(from,to){setFromDate(from);setToDate(to);setExportError('');}
 const canExport=['HR','Admin'].includes(role);
 const rows=filterAttendance(attendance,canExport?fromDate:attendanceDate,canExport?employeeId:'',canExport?toDate:attendanceDate);
 const options=[...new Map([...employees.map(e=>[String(e.id),e.name]),...attendance.filter(a=>!employees.some(e=>String(e.id)===String(a.employeeId))).map(a=>[String(a.employeeId),employee(a.employeeId)+' ('+a.employeeId+')'])]).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
 async function exportRows(){setExporting(true);setExportError('');try{await downloadAttendance(rows,employee,fromDate,employeeId,toDate);}catch(error){console.error('Attendance Excel export failed',error);setExportError('Could not download Excel: '+(error.message||'Please try again.'));}finally{setExporting(false);}}
 return <>{<section className="panel attendancepanel"><div className="panelhead"><div><h3>{t("Attendance")}</h3><p>{t('{name} · Today, {date} (IST)',{name:me.name,date:today()})}</p><p>{t(currentAttendance?.checkIn&&!currentAttendance?.checkOut?'You are punched in.':'Ready to punch in.')}</p></div><div className="actions"><button className={currentAttendance?.checkIn&&!currentAttendance?.checkOut?'':'primary'} disabled={busy||!me||!!(currentAttendance?.checkIn&&!currentAttendance?.checkOut)} onClick={()=>mutate('attendance',{kind:'in'})}>{t("Punch in")}</button><button className={currentAttendance?.checkIn&&!currentAttendance?.checkOut?'primary':''} disabled={busy||!me||!currentAttendance?.checkIn||!!currentAttendance?.checkOut} onClick={()=>mutate('attendance',{kind:'out'})}>{t("Punch out")}</button></div></div><div className="attendancestatus" role="status">{t(punchStage)}{!punchStage&&location&&location.status!=='captured'&&<p className="error">{locationMessage(location)}</p>}</div><div className="attendancefilters">{canExport&&<button disabled={busy} onClick={()=>onEdit('attendance')}>{t("Add attendance record")}</button>}{canExport?<><label>{t("From date")}<input aria-label={t("From date")} type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)}/></label><label>{t("To date")}<input aria-label={t("To date")} type="date" min={fromDate||undefined} value={toDate} onChange={e=>setToDate(e.target.value)}/></label></>:<label>{t("Attendance date")}<input aria-label={t("Attendance date")} type="date" value={attendanceDate} onChange={e=>setAttendanceDate(e.target.value)}/></label>}{canExport&&<label>{t("Employee")}<select aria-label={t('Employee filter')} value={employeeId} onChange={e=>setEmployeeId(e.target.value)}><option value="">{t("All employees")}</option>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}<button onClick={()=>canExport?chooseRange(today(),today()):setAttendanceDate(today())}>{t("Today")}</button>{canExport&&<button onClick={()=>{const day=today();chooseRange(day.slice(0,7)+'-01',indiaDate(new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0))));}}>{t("This month")}</button>}<button onClick={()=>canExport?chooseRange('',''):setAttendanceDate('')}>{t("All dates")}</button>{canExport&&<button disabled={busy||exporting||invalidRange||!rows.length} onClick={exportRows}>{t(exporting?'Preparing Excel...':'Download Excel')}</button>}<span className="muted">{syncedAt?t('Updated {time}',{time:time(syncedAt)}):''}</span></div>{canExport&&<p>{t("Download includes the selected employee and From/To dates, including both dates. Choose This month for a monthly report or All dates for full history. Times are in IST.")}</p>}{canExport&&invalidRange&&<p role="alert" className="error">{t("To date must be on or after From date.")}</p>}{exportError&&<p role="alert" className="error">{exportError}</p>}<Records rows={displayRows()} extraTitle={t("Saved locations / Actions")} extra={row=><div className="punchlocations"><RecordActions collection="attendance" record={row} user={me} db={db} onEdit={onEdit} mutate={mutate} busy={busy} allowDelete/><PunchLocation event={eventForPunch(row,accessEvents,'punchIn')} label="Punch in"/>{row.checkOut&&<PunchLocation event={eventForPunch(row,accessEvents,'punchOut')} label="Punch out"/>}</div>} columns={[["employeeId","Employee",employee],["date","Date",indiaDate],["workMode","Work mode",value=>value==='Work from office'?t("WFO"):value==='Work from home'?t("WFH"):value||t("Not specified")],["checkIn","Punch in",time],
["status","Status",value=>(
  <span className={
    'badge '+(
      value==='Late'?'pink':
      value==='Present'?'green':'amber'
    )
  }>
    {t(value)}
  </span>
)],["checkOut","Punch out",time],["workedHours","Session hours (full duration)"],["dailyHours","Total working hours (day)"]]}/></section>}</>;
}
