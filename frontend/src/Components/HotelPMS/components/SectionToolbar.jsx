/* eslint-disable react/prop-types */
import { useContext } from 'react';
import { createPortal } from 'react-dom';
import { SectionToolbarContext } from '../section-toolbar-context';

// Controls keep their section state and handlers while rendering in the shared header.
export default function SectionToolbar({ children, className = '' }) {
  const target = useContext(SectionToolbarContext);
  return target ? createPortal(<div className={className} data-section-toolbar>{children}</div>, target) : null;
}
