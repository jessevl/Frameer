import React from 'react';

interface DropdownProps {
  children: React.ReactNode;
  className?: string;
}

const Dropdown: React.FC<DropdownProps> = ({ children, className = '' }) => {
  return (
    <div className={`bg-[var(--color-surface-primary)] border border-[var(--color-border-default)] rounded-xl p-1 ${className}`}>
      {children}
    </div>
  );
};

export default Dropdown;
