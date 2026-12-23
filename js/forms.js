// ===== Entry forms =====
// Every entry screen in the app is built from this list.
// To add a field or a new entry type, change only this file.
//
// field types: date, khata, karigar, design, category, number, money, text, photo, select
// "owner: true" on a form = only the client (owner) sees it.

window.FORMS = [
  { id: 'work_issue', table: 'work_issue', icon: '→', fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'karigar_id', type: 'karigar', required: true },
    { name: 'design_id', type: 'design', required: true },
    { name: 'size', type: 'text', label: 'size' },
    { name: 'pcs', type: 'number', label: 'pcs', required: true },
    { name: 'photo_path', type: 'photo', label: 'photo' },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'work_receive', table: 'work_receive', icon: '✓', fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'karigar_id', type: 'karigar', required: true },
    { name: 'design_id', type: 'design', required: true },
    { name: 'size', type: 'text', label: 'size' },
    { name: 'pcs', type: 'number', label: 'pcs', required: true },
    { name: 'photo_path', type: 'photo', label: 'photo' },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'cutting', table: 'cutting', icon: '✂', fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'design_id', type: 'design', required: true },
    { name: 'size', type: 'text', label: 'size' },
    { name: 'pcs', type: 'number', label: 'pcs', required: true },
    { name: 'photo_path', type: 'photo', label: 'photo' },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'fabric_in', table: 'fabric_in', icon: '▦', fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'design_id', type: 'design' },
    { name: 'color', type: 'text', label: 'color' },
    { name: 'taka', type: 'number', label: 'taka', step: '0.01' },
    { name: 'meter', type: 'number', label: 'meter', step: '0.01' },
    { name: 'challan_no', type: 'text', label: 'challan' },
    { name: 'photo_path', type: 'photo', label: 'photo' },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'dispatch', table: 'dispatch', icon: '⇪', owner: true, fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'design_id', type: 'design', required: true },
    { name: 'pcs', type: 'number', label: 'pcs', required: true },
    { name: 'potla', type: 'number', label: 'potla' },
    { name: 'challan_no', type: 'text', label: 'challan' },
    { name: 'photo_path', type: 'photo', label: 'photo' },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  // new kharchi is entered for all karigar at once; one kharchi entry is changed with these fields
  { id: 'kharchi', table: 'kharchi', icon: '₹', special: 'kharchi_bulk', editFields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'karigar_id', type: 'karigar', required: true },
    { name: 'amount', type: 'money', label: 'amount', required: true },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'expenses', table: 'expenses', icon: '₹', owner: true, fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'category_id', type: 'category', required: true },
    { name: 'amount', type: 'money', label: 'amount', required: true },
    { name: 'photo_path', type: 'photo', label: 'photo' },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'orders', table: 'orders', icon: '✎', owner: true, fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'design_id', type: 'design', required: true },
    { name: 'qty', type: 'number', label: 'qty', required: true },
    { name: 'photo_path', type: 'photo', label: 'photo' },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'payments_in', table: 'payments_in', icon: '⇩', owner: true, fields: [
    { name: 'date', type: 'date' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'amount', type: 'money', label: 'amount', required: true },
    { name: 'mode', type: 'select', label: 'mode', options: ['Cash', 'Bank', 'UPI', 'Cheque'] },
    { name: 'note', type: 'text', label: 'note' }
  ]},
  { id: 'tasks', table: 'tasks', icon: '☐', fields: [
    { name: 'title', type: 'text', label: 'task', required: true },
    { name: 'due_date', type: 'date', label: 'due' },
    { name: 'khata_id', type: 'khata', allowAll: true }
  ]}
];

// Settings lists the client can edit (designs, karigar, kharcha types, khata)
window.MASTERS = {
  designs: { order: 'code', fields: [
    { name: 'code', type: 'text', label: 'code', required: true },
    { name: 'name', type: 'text', label: 'name', required: true },
    { name: 'vepari_rate', type: 'money', label: 'vepari_rate' },
    { name: 'karigar_rate', type: 'money', label: 'karigar_rate' },
    { name: 'active', type: 'bool', label: 'active' }
  ]},
  karigars: { order: 'name', fields: [
    { name: 'name', type: 'text', label: 'name', required: true },
    { name: 'phone', type: 'text', label: 'phone' },
    { name: 'khata_id', type: 'khata', required: true },
    { name: 'active', type: 'bool', label: 'active' }
  ]},
  expense_categories: { order: 'sort', fields: [
    { name: 'name', type: 'text', label: 'name', required: true },
    { name: 'sort', type: 'number', label: 'sort' },
    { name: 'active', type: 'bool', label: 'active' }
  ]},
  khatas: { order: 'id', fields: [
    { name: 'name', type: 'text', label: 'name', required: true },
    { name: 'active', type: 'bool', label: 'active' }
  ]}
};
