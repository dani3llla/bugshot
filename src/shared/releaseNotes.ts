export interface ReleaseNoteSection {
  title: string;
  items: string[];
}

export interface ReleaseNoteEntry {
  version: string;
  date: string;
  headline: string;
  sections: ReleaseNoteSection[];
}

export const RELEASE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '1.0.3',
    date: 'Dezembro 2026',
    headline: 'Captura inteligente em 1 clique, seleção em bloco e mais controle no editor',
    sections: [
      {
        title: 'Captura de Tela',
        items: [
          'Sugestão automática de áreas de captura: ao passar o mouse sobre janelas ou áreas de conteúdo, o BugShot destaca a região e captura em 1 clique (arrastar continua funcionando normalmente, e Scroll ou Espaço alterna entre conteúdo, janela e tela).',
        ],
      },
      {
        title: 'Editor de Anotações',
        items: [
          'Caixa de seleção por arraste (Cursor V): clique, segure e arraste para selecionar vários elementos de uma vez para mover juntos, duplicar (Ctrl+D) ou excluir em lote (Delete). Também suporta Shift/Ctrl + Clique e Ctrl+A.',
          'Cores independentes no Preenchimento (Retângulo e Oval): a Cor da linha e a Cor do preenchimento agora são individuais.',
          'Spotlight (Área delimitada) com cores individuais para a borda interna e a borda externa.',
          'Limite mínimo de redimensionamento reduzido para 6px (antes 28px), espessura mínima de 1px e espessura padrão da linha ajustada para 2px.',
        ],
      },
      {
        title: 'Aplicativo',
        items: [
          'Janela de novidades (Release Notes) exibida automaticamente uma única vez após cada atualização.',
        ],
      },
    ],
  },
];

export function getReleaseNotesForVersion(version: string): ReleaseNoteEntry {
  const clean = version.replace(/^v/i, '').trim();
  return (
    RELEASE_NOTES.find((r) => r.version === clean) ??
    RELEASE_NOTES[0]
  );
}
