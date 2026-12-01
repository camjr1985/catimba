import React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { AdvertisingFormats, BrandHub } from './brand-hub.jsx';

const container = document.getElementById('brand-hub');
if (container) hydrateRoot(container, <BrandHub />);

const advertising = document.getElementById('brand-ad-slot');
if (advertising) hydrateRoot(advertising, <AdvertisingFormats />);
