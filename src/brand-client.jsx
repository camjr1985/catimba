import React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { BrandHub } from './brand-hub.jsx';

const container = document.getElementById('brand-hub');
if (container) hydrateRoot(container, <BrandHub />);
