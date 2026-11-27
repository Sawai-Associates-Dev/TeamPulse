export function formHasChanges(form){
 return Array.from(form.elements).some(control=>{
  if(control.tagName==='SELECT')return Array.from(control.options).some(option=>option.selected!==option.defaultSelected);
  if(control.type==='checkbox'||control.type==='radio')return control.checked!==control.defaultChecked;
  return control.value!==control.defaultValue;
 });
}
