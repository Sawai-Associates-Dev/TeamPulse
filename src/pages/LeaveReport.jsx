import {useEffect,useMemo,useState} from 'react';
import React from "react";
import {request} from '../data/client.js';
import {filterLeaveReport,leaveReportCsv,leaveReportMetrics,leaveReportRows} from '../utils/leaveReport.js';

const reportRoles=['Admin','HR','Team Leader','Employee'];
const statusChoices=['Approved','Pending','Rejected'];
const metricLabels=[
 ['totalRequests','Total leave requests'],
 ['approvedDays','Approved leave days'],
 ['pendingRequests','Pending requests'],
 ['rejectedRequests','Rejected requests'],
 ['leaveBalance','Leave balance']
];
const numberLabel=value=>Number.isInteger(value)?String(value):Number(value||0).toFixed(1);

export default function LeaveReport({role}){
 const[records,setRecords]=useState([]),[employees,setEmployees]=useState([]),[policy,setPolicy]=useState({workingDays:[1,2,3,4,5,6],holidays:[]});
 const[loading,setLoading]=useState(true),[error,setError]=useState('');
 const[employeeId,setEmployeeId]=useState(''),[status,setStatus]=useState(''),[type,setType]=useState(''),[fromDate,setFromDate]=useState(''),[toDate,setToDate]=useState('');
 async function load(){
  setLoading(true);setError('');
  try{
   const result=await request('leaveReport');
   if(!result||!Array.isArray(result.records)||!Array.isArray(result.employees))throw new Error('The Apps Script backend is outdated. Deploy the latest deployment/Code.gs and reload.');
   setRecords(result.records);setEmployees(result.employees);setPolicy(result.leavePolicy||{workingDays:[1,2,3,4,5,6],holidays:[]});
  }catch(failure){setError(failure.message||'Unable to load the leave report.');}
  finally{setLoading(false);}
 }
 useEffect(()=>{
  if(!reportRoles.includes(role)){setError('You are not allowed to view leave reports.');setLoading(false);return;}
  load();
 },[role]);

 const report=useMemo(()=>leaveReportRows(records,policy),[records,policy]);
 const filtered=useMemo(()=>filterLeaveReport(report,{employeeId,status,type,fromDate,toDate}),[report,employeeId,status,type,fromDate,toDate]);
 const metrics=useMemo(()=>leaveReportMetrics(filtered,policy),[filtered,policy]);
 const dateRangeInvalid=Boolean(fromDate&&toDate&&fromDate>toDate);
 const statuses=[...new Set([...statusChoices,...report.map(record=>record.status).filter(Boolean)])];
 const types=[...new Set(report.map(record=>record.type).filter(Boolean))].sort();
 function download(){
  const blob=new Blob(['\uFEFF',leaveReportCsv(filtered,policy)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='leave-report.csv';document.body.appendChild(link);
  try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 }

 if(!reportRoles.includes(role))return <section className="panel leave-report"><h3>Leave report</h3><p className="error" role="alert">{error}</p></section>;
 return <section className="panel leave-report">
  <div className="panelhead">
   <div><h3>Leave report</h3><p>Leave report entries are drawn from existing Leave Management records.</p></div>
   <button type="button" disabled={loading} onClick={load}>{loading?'Loading…':'Refresh report'}</button>
  </div>
  {error&&<p className="error" role="alert">{error}<button type="button" onClick={load}>Try again</button></p>}
  <div className="leave-report-metrics">
   {metricLabels.map(([key,label])=><div key={key}><small className="muted">{label}</small><strong>{key==='approvedDays'?numberLabel(metrics[key]):metrics[key]}</strong></div>)}
  </div>
  <div className="attendancefilters leave-report-filters">
   <label>Employee<select value={employeeId} onChange={event=>setEmployeeId(event.target.value)}><option value="">All employees</option>{employees.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
   <label>Leave status<select value={status} onChange={event=>setStatus(event.target.value)}><option value="">All statuses</option>{statuses.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
   <label>Leave type<select value={type} onChange={event=>setType(event.target.value)}><option value="">All leave types</option>{types.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
   <label>From date<input type="date" value={fromDate} onChange={event=>setFromDate(event.target.value)}/></label>
   <label>To date<input type="date" value={toDate} onChange={event=>setToDate(event.target.value)}/></label>
   <button type="button" disabled={loading||dateRangeInvalid||filtered.length===0} onClick={download}>Download CSV</button>
  </div>
  <p className="muted leave-report-note">Date filters include leave requests that overlap the selected date range. Working days use the configured work week and holidays. Leave balance is not configured.</p>
  {dateRangeInvalid&&<p className="error" role="alert">To date must be on or after From date.</p>}
  {loading?<p role="status">Loading leave report…</p>:error?null:filtered.length===0?<p className="empty" role="status">No leave records match the selected filters.</p>:
   <div className="tablewrap"><table><thead><tr>{['Employee','Employee ID','Leave type','From date','To date','Working leave days','Leave status','Applied date'].map(label=><th key={label}>{label}</th>)}</tr></thead>
    <tbody>{filtered.map((record,index)=><tr key={record.id||`${record.employeeId}-${record.start}-${index}`}><td>{record.employeeName}</td><td>{record.employeeId}</td><td>{record.type}</td><td>{record.start}</td><td>{record.end}</td><td>{numberLabel(record.workingDays)}</td><td>{record.status||'Unknown'}</td><td>{record.appliedDate}</td></tr>)}</tbody>
   </table></div>}
 </section>;
}
