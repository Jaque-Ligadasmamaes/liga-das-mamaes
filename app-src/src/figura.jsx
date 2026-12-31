// Figura da assistente. Neutra por enquanto: quando a Jaque aprovar o desenho dela, troca só este arquivo.
export default function Figura({ tamanho = 48 }) {
  return (
    <svg className="figura" width={tamanho} height={tamanho} viewBox="0 0 96 96" aria-hidden="true">
      <circle cx="62" cy="17" r="13" fill="#F2B84B" />
      <path d="M48 14c21 0 38 14.5 38 33.500S69 81 48 81c-4.500 0-8.800-.7-12.700-1.900L17 88l3.800-15.500C14 66.400 10 57.500 10 47.500 10 28.500 27 14 48 14z" fill="#E8746A" />
      <path d="M12.500 38C18 23 32 14 48 14c17 0 31.300 9.500 36.300 23-10 2-22-1.500-29-9-7 8-24 13-42.800 10z" fill="#F2B84B" />
      <circle cx="35" cy="50" r="4" fill="#1F4E5F" /><circle cx="61" cy="50" r="4" fill="#1F4E5F" />
      <path d="M38 61c5.500 6.500 14.500 6.500 20 0" fill="none" stroke="#1F4E5F" strokeWidth="4" strokeLinecap="round" />
      <circle cx="26" cy="58" r="4.500" fill="#FFF6EE" opacity=".45" /><circle cx="70" cy="58" r="4.500" fill="#FFF6EE" opacity=".45" />
    </svg>
  );
}
