const PATHS = {
  waiting: 'M12 6.500V12l3.500 2.500',
  success: 'M7 12.500l3.500 3.500L17 8.500',
  failure: 'M12 7v6M12 16.500v.01',
  neutral: 'M8 12h8',
};

export const StatusIcon = ({ tone }: { tone: keyof typeof PATHS }) => (
  <svg className="status-icon" viewBox="0 0 24 24" width="48" height="48" aria-hidden="true">
    <circle cx="12" cy="12" r="11" />
    <path d={PATHS[tone]} />
  </svg>
);
