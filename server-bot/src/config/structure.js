export const SERVER_STRUCTURE = [
  {
    name: 'الإدارة واللوجات',
    privateToStaff: true,
    channels: [
      { name: 'شات-الإدارة', type: 'text' },
      { name: 'لوج-الحماية', type: 'text' },
      { name: 'لوج-الدوام-والإجازات', type: 'text' },
      { name: 'لوج-التذاكر', type: 'text' },
    ],
  },
  {
    name: 'التذاكر والدعم',
    privateToStaff: false,
    channels: [
      { name: 'فتح-تذكرة', type: 'text' },
    ],
  },
  {
    name: 'الدوام والإجازات',
    privateToStaff: false,
    channels: [
      { name: 'لوحة-الدوام', type: 'text' },
      { name: 'لوحة-الإجازات', type: 'text' },
      { name: 'ترتيب-الورديات', type: 'text' },
    ],
  },
  {
    name: 'الموسيقى',
    privateToStaff: false,
    channels: [
      { name: 'تحكم-الموسيقى', type: 'text' },
      { name: 'غرفة الموسيقى', type: 'voice' },
    ],
  },
];
