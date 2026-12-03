import React, { useState } from 'react';

function ChannelLogo({ name, asset }) {
  const revision = asset === 'resenha' ? '?v=20261203-resenha-1' : '';
  return (
    <picture className="brand-channel-logo">
      <source type="image/webp" srcSet={`assets/hosts/${asset}-160.webp${revision} 160w, assets/hosts/${asset}-320.webp${revision} 320w`} sizes="52px" />
      <img src={`assets/hosts/${asset}-160.webp${revision}`} alt={name} width="52" height="52" decoding="async" />
    </picture>
  );
}

function ChronicleLink({ author, asset, href }) {
  return (
    <a className="brand-chronicle" href={href}>
      <img src={`assets/hosts/${asset}-160.webp`} alt="" width="36" height="36" decoding="async" />
      <span className="brand-chronicle-copy"><strong>Crônica do {author}</strong></span>
    </a>
  );
}

export function AdvertisingFormats() {
  const [expanded, setExpanded] = useState(false);
  return (
    <details className="brand-ad" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary>
        <span className="brand-ad-label">Publicidade</span>
        <span className="brand-ad-message">Sua marca também entra em campo.</span>
        <span className="brand-ad-action">{expanded ? 'Fechar formatos' : 'Ver formatos'}</span>
      </summary>
      <div className="brand-ad-formats">
        <div><h3>No portal</h3><p>Presença junto das notícias e da resenha.</p></div>
        <div><h3>Nas redes sociais</h3><p>Divulgação nos conteúdos dos nossos canais.</p></div>
        <div><h3>Na resenha</h3><p>Parcerias que fazem parte da conversa sobre futebol.</p></div>
        <p className="brand-ad-note">Espaço disponível para parceiros do Catimba. Em breve, mais informações comerciais.</p>
      </div>
    </details>
  );
}

export function BrandHub() {
  return (
    <>
      <div className="brand-channel-grid" aria-label="Canais e crônicas do Catimba">
        <div className="brand-primary">
          <a className="brand-channel brand-channel--primary" href="https://www.youtube.com/@resenhaesportesmais" target="_blank" rel="noopener noreferrer" aria-label="Resenha Esporte Mais, canal principal no YouTube (abre em nova aba)">
            <ChannelLogo name="Resenha Esporte Mais" asset="resenha" />
            <span className="brand-channel-copy"><span className="brand-channel-kicker">Canal principal</span><strong>Resenha Esporte Mais</strong><span>Com Carlinhos</span></span>
            <span className="brand-channel-watch">Assistir</span>
          </a>
        </div>
        <a className="brand-channel brand-channel--secondary" href="https://www.youtube.com/@tibacast" target="_blank" rel="noopener noreferrer" aria-label="TibaCast no YouTube (abre em nova aba)">
          <ChannelLogo name="TibaCast" asset="tibacast" />
          <span className="brand-channel-copy"><span className="brand-channel-kicker">A conversa continua</span><strong>TibaCast</strong><span>Com Tiba</span></span>
          <span className="brand-channel-watch">Assistir</span>
        </a>
        <div className="brand-chronicles" aria-label="Nossas crônicas">
          <ChronicleLink author="Carlinhos" asset="carlinhos" href="./cronica-carlinhos.html" />
          <ChronicleLink author="Tiba" asset="tiba" href="./cronica-tiba.html" />
        </div>
      </div>
    </>
  );
}
