export function filterStudents(students,group,query){
 const search=query.trim().toLowerCase();
 return students.filter(s=>(group==='Все группы'||s.groupIds.some(id=>String(id)===String(group)))&&s.email.toLowerCase().includes(search));
}
