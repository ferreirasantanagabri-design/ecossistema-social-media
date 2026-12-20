import {
  defaultCaptureChecklist, defaultChecklist, type PlanningDoc, type PlanningItem,
} from './plannings';

// Planejamento editorial da Big Merchandising — Janeiro de 2027,
// transcrito do texto passado pelo Gabriel, item a item, sem conteúdo inventado.

type Scene = { label: string; content: string };

function scenes(rows: [string, string][]): Scene[] {
  return rows.map(([label, content]) => ({ label, content }));
}

function execSlot(weekNumber: number, sort: number) {
  return {
    weekNumber,
    kind: "execucao",
    format: "Stories de execução",
    code: "Stories de execução",
    title: "Sequência de execução — a detalhar",
    approach:
      "Slot previsto no volume do mês (uma sequência extra semanal com fotos amostradas), mas sem detalhamento no planejamento. Tema a definir pelo Gabriel.",
    points: [] as string[],
    slides: [] as Scene[],
    scenes: [] as Scene[],
    sequence: [] as string[],
    captureNotes: "",
    direction: "",
    reference: "",
    priorityLabel: "",
    priorityRank: null,
    substitutable: "",
    status: "a_detalhar",
    notes: "Pendente de detalhamento: o planejamento só prevê o volume, sem tema nem sequência.",
    pendingDetail: true,
    sort,
  };
}

const BIG_JANEIRO_2027_RAW = {
  planning: {
    client: "Big Merchandising",
    month: 1,
    year: 2027,
    monthLabel: "Janeiro de 2027",
    theme: "O varejo por dentro",
    pillar: "Autoridade e conhecimento",
    generalObjective:
      "Ampliar a compreensão sobre o funcionamento do varejo, apresentar os desafios de uma operação comercial e demonstrar como organização, abastecimento, gestão e execução contribuem para o desempenho das lojas.",
    narrative: [
      "Conhecer a estrutura do varejo.",
      "Entender os diferentes formatos de operação.",
      "Descobrir o caminho dos produtos.",
      "Compreender como a organização influencia a compra.",
    ],
    strategicDirection:
      "Janeiro precisa funcionar como uma introdução ao universo do varejo. Não precisamos esgotar os assuntos neste primeiro mês, pois teremos outros cinco meses para aprofundar os temas.\n\nA progressão editorial é:\n• Semana 1: mostrar a dimensão do varejo.\n• Semana 2: apresentar os diferentes canais.\n• Semana 3: revelar os processos operacionais.\n• Semana 4: conectar organização e experiência de compra.",
    finalRecommendation:
      "Manter janeiro predominantemente educativo, mas sempre relacionando os assuntos à realidade da operação comercial. A Big não deve parecer apenas uma página que explica o que é varejo; deve demonstrar que conhece o que acontece dentro dele.",
    nextBridge:
      "Isso também prepara o terreno para fevereiro, quando entraremos em Pessoas e Gestão de Campo, trazendo o elemento humano para dentro dessa estrutura que apresentamos em janeiro.",
    declaredVolume: {
      feed: 8,
      feedNote:
        "4 estáticos + 3 carrosséis/mini carrosséis + 1 estático adicional na semana de respiro.",
      reels: 4,
      reelsNote: "Um vídeo por semana.",
      stories: 8,
      storiesNote: "Duas sequências estratégicas por semana.",
      execution: 4,
      executionNote: "Uma sequência extra semanal com fotos amostradas.",
      distributionNote:
        "A distribuição de formatos pode ser ajustada conforme a regra de produção mensal, mantendo uma semana com dois estáticos e alternando mini carrosséis e carrosséis nas demais.",
    },
    alerts: [
      {
        id: "volume-feed",
        severity: "atencao",
        title: "Divergência no volume de feed — decidir",
        body: "O volume declarado diz 8 publicações de feed = 4 estáticos + 3 carrosséis/mini carrosséis + 1 estático adicional na semana de respiro. Mas as 4 semanas detalhadas já somam 5 estáticos + 3 carrosséis/mini carrosséis = 8, sem nenhum item de respiro detalhado. Decidir: o estático de respiro já está contado entre os 5 (total 8) ou é um 9º item a criar?",
        resolved: false,
      },
      {
        id: "stories-execucao",
        severity: "pendente",
        title: "4 Stories de execução sem detalhamento",
        body: "Os 4 Stories de execução (um por semana, com fotos amostradas) aparecem só no volume previsto, sem tema nem sequência. Foi criado 1 slot pendente por semana, marcado como “a detalhar”, sem inventar tema.",
        resolved: false,
      },
      {
        id: "prioridade-reels",
        severity: "info",
        title: "Prioridade dos Reels: seleção × preservação",
        body: "A tabela de seleção estratégica coloca o Reel da Semana 2 (supermercado x atacarejo) como prioridade 1, substituível com trend contextualizada. Mas a orientação é preservar o Reel da Semana 3 (caminho do produto à gôndola, prioridade 2, substituição não recomendável) se houver limitação de captação. Os demais podem receber adaptações mantendo coerência com o tema e o posicionamento da marca.",
        resolved: false,
      },
    ],
    reviewChunks: [] as string[],
    rawText: "",
  },
  weeks: [
    {
      number: 1,
      title: "O varejo é muito maior do que parece",
      periodLabel: "04 a 10 de janeiro",
      startDate: "2027-01-04",
      endDate: "2027-01-10",
      objective:
        "Apresentar a complexidade do varejo e mostrar que uma loja depende de diferentes setores e atividades para funcionar adequadamente.",
    },
    {
      number: 2,
      title: "O varejo possui diferentes formatos",
      periodLabel: "11 a 17 de janeiro",
      startDate: "2027-01-11",
      endDate: "2027-01-17",
      objective:
        "Apresentar os diferentes canais de varejo e explicar como suas características influenciam a operação comercial, o comportamento de compra e a organização das lojas.",
    },
    {
      number: 3,
      title: "Do estoque à gôndola: a operação acontecendo",
      periodLabel: "18 a 24 de janeiro",
      startDate: "2027-01-18",
      endDate: "2027-01-24",
      objective:
        "Apresentar os processos que garantem a disponibilidade dos produtos e mostrar a importância da organização e do abastecimento para o desempenho do varejo.",
    },
    {
      number: 4,
      title: "A organização também vende",
      periodLabel: "25 a 31 de janeiro",
      startDate: "2027-01-25",
      endDate: "2027-01-31",
      objective:
        "Mostrar como layout, setorização e exposição influenciam a circulação, a percepção dos produtos e a jornada de compra do consumidor.",
    },
  ],
  items: [
    // ---------- SEMANA 1 ----------
    {
      weekNumber: 1, kind: "post", format: "Estático", code: "Post 01",
      title: "O varejo é muito mais do que uma loja cheia.",
      approach:
        "Uma operação comercial envolve muito mais do que produtos expostos e consumidores circulando. Existe uma estrutura de abastecimento, organização, reposição, precificação e atendimento que sustenta toda a experiência.",
      points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "",
      direction:
        "Apresentar a ideia de que o funcionamento do varejo depende de um conjunto de atividades integradas.",
      reference: "umdasch.com", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 1,
    },
    {
      weekNumber: 1, kind: "post", format: "Estático", code: "Post 02",
      title: "Cada setor tem uma função na experiência de compra.",
      approach: "Explorar as particularidades de diferentes setores de um supermercado:",
      points: [
        "Hortifruti: frescor e apresentação.",
        "Mercearia: abastecimento e organização.",
        "Açougue: conservação e atendimento.",
        "Padaria: qualidade e experiência.",
        "Refrigerados: conservação e disponibilidade.",
      ],
      slides: [] as Scene[], scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "",
      direction: "Demonstrar que cada departamento possui necessidades operacionais próprias.",
      reference: "exposupermercados.com.br", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 2,
    },
    {
      weekNumber: 1, kind: "reel", format: "Reel", code: "Reel 01",
      title: "Um passeio pelos diferentes setores de um supermercado.",
      approach: "", points: [] as string[], slides: [] as Scene[],
      scenes: scenes([
        ["Abertura", "Você já parou para observar quantas operações existem dentro de um supermercado?"],
        ["Cena 01", "Apresentação do hortifruti."],
        ["Cena 02", "Apresentação da mercearia."],
        ["Cena 03", "Apresentação dos refrigerados."],
        ["Cena 04", "Apresentação da padaria."],
        ["Encerramento", "Cada setor tem suas particularidades. Juntos, eles fazem o varejo acontecer."],
      ]),
      sequence: [] as string[],
      captureNotes: "Planos abertos, detalhes de produtos, gôndolas e movimentação dos setores.",
      direction: "", reference: "",
      priorityLabel: "Prioridade de captação", priorityRank: 3, substitutable: "Sim",
      status: "a_produzir", notes: "Captação própria.", pendingDetail: false, sort: 3,
    },
    {
      weekNumber: 1, kind: "stories", format: "Stories", code: "Stories 01 — Interação",
      title: "Qual setor você mais visita?",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "Quando você entra em um supermercado, qual setor costuma visitar primeiro?",
        "Enquete: Hortifruti ou Mercearia?",
        "Enquete: Padaria ou Açougue?",
        "Cada setor possui uma dinâmica diferente. E todos fazem parte de uma grande operação.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 4,
    },
    {
      weekNumber: 1, kind: "stories", format: "Stories", code: "Stories 02 — Curiosidade",
      title: "O que acontece nos bastidores de uma loja?",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "Você vê os produtos nas prateleiras. Mas sabe o que acontece antes disso?",
        "Recebimento, conferência, armazenamento e abastecimento.",
        "Tudo precisa funcionar em conjunto para garantir produtos disponíveis.",
        "O varejo acontece muito antes de o consumidor chegar ao caixa.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 5,
    },
    execSlot(1, 6),
    // ---------- SEMANA 2 ----------
    {
      weekNumber: 2, kind: "post", format: "Estático", code: "Post 01",
      title: "Supermercado, atacado e atacarejo não são a mesma coisa.",
      approach:
        "Explicar que, embora todos comercializem produtos, esses formatos possuem propostas comerciais e estruturas operacionais diferentes.",
      points: [
        "Supermercado: foco na compra de abastecimento cotidiano e experiência de consumo.",
        "Atacado: comercialização em maiores volumes, frequentemente voltada a comerciantes e empresas.",
        "Atacarejo: combinação de características do atacado e do varejo, atendendo consumidores finais e compradores profissionais.",
      ],
      slides: [] as Scene[], scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "", direction: "",
      reference: "institucional.giassi.com.br", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 1,
    },
    {
      weekNumber: 2, kind: "post", format: "Mini carrossel", code: "Post 02",
      title: "3 formatos de varejo e o que muda em cada um.",
      approach: "", points: [] as string[],
      slides: scenes([
        ["Slide 1", "3 formatos de varejo e suas diferenças."],
        ["Slide 2", "Supermercado: variedade, conveniência e compras cotidianas."],
        ["Slide 3", "Atacado: volume, escala e abastecimento comercial."],
        ["Slide 4", "Atacarejo: preços por volume e atendimento a diferentes públicos."],
        ["Slide 5", "Cada formato exige uma estratégia de operação."],
      ]),
      scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "",
      direction: "Trabalhar diferenças práticas, sem transformar o conteúdo em uma comparação de preços.",
      reference: "", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 2,
    },
    {
      weekNumber: 2, kind: "reel", format: "Reel", code: "Reel 02",
      title: "Supermercado e atacarejo: quais são as diferenças na prática?",
      approach: "", points: [] as string[], slides: [] as Scene[],
      scenes: scenes([
        ["Abertura", "Você sabe diferenciar um supermercado de um atacarejo?"],
        ["Cena 01", "Mostrar uma loja com características de supermercado."],
        ["Cena 02", "Apresentar características de um atacarejo."],
        ["Cena 03", "Explicar diferenças de exposição, volume e proposta comercial."],
        ["Encerramento", "Formatos diferentes, operações diferentes e estratégias específicas."],
      ]),
      sequence: [] as string[],
      captureNotes:
        "Imagens de estabelecimentos com características distintas, preferencialmente com autorização.",
      direction: "", reference: "",
      priorityLabel: "Prioritário 1 do mês", priorityRank: 1,
      substitutable: "Sim, com trend contextualizada",
      status: "a_produzir", notes: "Captação própria.", pendingDetail: false, sort: 3,
    },
    {
      weekNumber: 2, kind: "stories", format: "Stories", code: "Stories 01 — Quiz",
      title: "Você conhece os formatos de varejo?",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "Supermercado e atacarejo possuem a mesma proposta comercial?",
        "Quiz: Sim / Não.",
        "Atacado é necessariamente voltado apenas para comerciantes?",
        "Quiz: Sim / Não.",
        "Cada formato possui características próprias e exige atenção à sua dinâmica operacional.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 4,
    },
    {
      weekNumber: 2, kind: "stories", format: "Stories", code: "Stories 02 — Educativo",
      title: "Como cada canal atende diferentes necessidades?",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "Nem todo consumidor compra da mesma maneira.",
        "Algumas pessoas priorizam praticidade e compras frequentes.",
        "Outras procuram volumes maiores e oportunidades de abastecimento.",
        "É por isso que conhecer o canal é fundamental para desenvolver boas estratégias comerciais.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 5,
    },
    execSlot(2, 6),
    // ---------- SEMANA 3 ----------
    {
      weekNumber: 3, kind: "post", format: "Estático", code: "Post 01",
      title: "O depósito também faz parte da experiência de compra.",
      approach:
        "O consumidor normalmente não tem contato com o depósito, mas sua organização influencia diretamente a disponibilidade dos produtos nas lojas.",
      points: [
        "Organização dos produtos.",
        "Controle de estoque.",
        "Facilidade de localização.",
        "Agilidade no abastecimento.",
        "Redução de perdas e desorganização.",
      ],
      slides: [] as Scene[], scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "",
      direction:
        "Mostrar que uma boa experiência de compra também depende de processos que acontecem longe dos olhos do consumidor.",
      reference: "distribuidorpro.com.br", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 1,
    },
    {
      weekNumber: 3, kind: "post", format: "Carrossel", code: "Post 02",
      title: "Do recebimento à gôndola: o caminho de um produto.",
      approach: "", points: [] as string[],
      slides: scenes([
        ["Slide 1", "Do recebimento à gôndola: o caminho de um produto."],
        ["Slide 2", "Recebimento: conferência dos produtos e mercadorias."],
        ["Slide 3", "Armazenamento: organização e conservação adequadas."],
        ["Slide 4", "Abastecimento: movimentação dos produtos até a área de venda."],
        ["Slide 5", "Exposição: organização e apresentação na gôndola."],
        ["Slide 6", "Disponibilidade: o produto pronto para encontrar seu consumidor."],
      ]),
      scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "",
      direction:
        "Apresentar a sequência operacional e reforçar que cada etapa influencia a seguinte.",
      reference: "", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 2,
    },
    {
      weekNumber: 3, kind: "reel", format: "Reel", code: "Reel 03",
      title: "O caminho de um produto até chegar à prateleira.",
      approach: "", points: [] as string[], slides: [] as Scene[],
      scenes: scenes([
        ["Abertura", "Antes de chegar à sua cesta, um produto percorre um caminho dentro do varejo."],
        ["Cena 01", "Recebimento e conferência."],
        ["Cena 02", "Organização no estoque."],
        ["Cena 03", "Separação e movimentação."],
        ["Cena 04", "Abastecimento da gôndola."],
        ["Cena 05", "Organização e exposição final."],
        ["Encerramento", "Por trás de cada produto disponível, existe uma operação que precisa funcionar."],
      ]),
      sequence: [] as string[],
      captureNotes:
        "Priorizar imagens reais de estoque, movimentação de mercadorias, colaboradores e abastecimento.",
      direction: "", reference: "",
      priorityLabel: "Prioridade máxima de captação", priorityRank: 2,
      substitutable: "Não recomendável — preservar este Reel",
      status: "a_produzir",
      notes:
        "Captação própria. Este é o Reel que mais merece investimento em captação própria no mês: oportunidade de demonstrar conhecimento operacional com imagens concretas.",
      pendingDetail: false, sort: 3,
    },
    {
      weekNumber: 3, kind: "stories", format: "Stories", code: "Stories 01 — Curiosidade",
      title: "Você já pensou no caminho de um produto?",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "Antes de chegar à gôndola, um produto passa por diferentes etapas.",
        "Recebimento, armazenamento e abastecimento.",
        "Cada etapa tem sua importância para a disponibilidade.",
        "É uma operação que acontece todos os dias, mesmo quando ninguém está olhando.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 4,
    },
    {
      weekNumber: 3, kind: "stories", format: "Stories", code: "Stories 02 — Bastidores",
      title: "Organização e abastecimento fazem diferença.",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "Uma loja organizada começa muito antes da exposição.",
        "Produtos precisam estar corretamente armazenados e disponíveis.",
        "O abastecimento contribui para manter as gôndolas organizadas.",
        "Eficiência operacional também se constrói nos detalhes.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 5,
    },
    execSlot(3, 6),
    // ---------- SEMANA 4 ----------
    {
      weekNumber: 4, kind: "post", format: "Estático", code: "Post 01",
      title: "Uma boa experiência começa antes de chegar ao caixa.",
      approach:
        "A experiência de compra é construída desde a entrada na loja, passando pela circulação, localização dos produtos, organização das gôndolas e facilidade de encontrar o que se procura.",
      points: [
        "Organização dos ambientes.",
        "Facilidade de localização.",
        "Disponibilidade dos produtos.",
        "Comunicação visual.",
        "Experiência de circulação.",
      ],
      slides: [] as Scene[], scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "",
      direction:
        "Apresentar a organização como parte da estratégia comercial e da experiência do consumidor.",
      reference: "cpm-int.com", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 1,
    },
    {
      weekNumber: 4, kind: "post", format: "Mini carrossel", code: "Post 02",
      title: "Como o layout e a setorização orientam a circulação na loja?",
      approach: "", points: [] as string[],
      slides: scenes([
        ["Slide 1", "Como o layout e a setorização orientam a circulação?"],
        ["Slide 2", "Organização: facilita a identificação dos setores."],
        ["Slide 3", "Sinalização: ajuda o consumidor a encontrar produtos."],
        ["Slide 4", "Exposição: destaca categorias e facilita a visualização."],
        ["Slide 5", "Circulação: influencia a jornada de compra dentro da loja."],
      ]),
      scenes: [] as Scene[], sequence: [] as string[],
      captureNotes: "",
      direction:
        "Explicar que o layout não é apenas uma questão estética: ele participa da construção da experiência de compra.",
      reference: "", priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 2,
    },
    {
      weekNumber: 4, kind: "reel", format: "Reel", code: "Reel 04",
      title: "Como a organização de uma loja influencia a jornada de compra?",
      approach: "", points: [] as string[], slides: [] as Scene[],
      scenes: scenes([
        ["Abertura", "Você já percebeu como algumas lojas tornam a compra muito mais fácil?"],
        ["Cena 01", "Mostrar a organização e identificação dos setores."],
        ["Cena 02", "Mostrar a sinalização e localização dos produtos."],
        ["Cena 03", "Mostrar a organização das gôndolas."],
        ["Cena 04", "Mostrar a exposição de produtos e pontos de destaque."],
        ["Encerramento", "Uma loja bem organizada também comunica, orienta e facilita a experiência de compra."],
      ]),
      sequence: [] as string[],
      captureNotes:
        "Planos abertos dos corredores, sinalização, gôndolas e pontos de exposição diferenciada.",
      direction: "", reference: "",
      priorityLabel: "", priorityRank: 4, substitutable: "Sim",
      status: "a_produzir", notes: "Captação própria.", pendingDetail: false, sort: 3,
    },
    {
      weekNumber: 4, kind: "stories", format: "Stories", code: "Stories 01 — Interação",
      title: "Você costuma seguir uma rota na loja?",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "Quando você entra em um supermercado, costuma seguir sempre o mesmo caminho?",
        "Enquete: Sim, tenho minha rota / Não, vou conforme a necessidade.",
        "Você já percebeu como a organização ajuda a encontrar o que procura?",
        "O layout também faz parte da experiência de compra.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 4,
    },
    {
      weekNumber: 4, kind: "stories", format: "Stories", code: "Stories 02 — Curiosidade",
      title: "A organização dos setores é mais estratégica do que parece.",
      approach: "", points: [] as string[], slides: [] as Scene[], scenes: [] as Scene[],
      sequence: [
        "A localização dos produtos influencia a maneira como o consumidor percorre a loja.",
        "A sinalização facilita a identificação dos setores.",
        "Uma exposição organizada melhora a visualização dos produtos.",
        "No varejo, cada detalhe pode contribuir para uma experiência melhor.",
      ],
      captureNotes: "", direction: "", reference: "",
      priorityLabel: "", priorityRank: null, substitutable: "",
      status: "a_produzir", notes: "", pendingDetail: false, sort: 5,
    },
    execSlot(4, 6),
  ],
};

/** Planejamento da Big pronto para semear (idempotente pelo seedKey) ou
 *  importar manualmente como exemplo para o cliente escolhido. */
export function bigJanuary2027Planning(clientId: string): PlanningDoc {
  const raw = BIG_JANEIRO_2027_RAW;
  return {
    clientId,
    seedKey: 'big-merchandising-janeiro-2027',
    month: raw.planning.month,
    year: raw.planning.year,
    monthLabel: raw.planning.monthLabel,
    theme: raw.planning.theme,
    pillar: raw.planning.pillar,
    generalObjective: raw.planning.generalObjective,
    narrative: [...raw.planning.narrative],
    strategicDirection: raw.planning.strategicDirection,
    finalRecommendation: raw.planning.finalRecommendation,
    nextBridge: raw.planning.nextBridge,
    declaredVolume: { ...raw.planning.declaredVolume },
    alerts: raw.planning.alerts.map((a) => ({ ...a, severity: a.severity as PlanningDoc['alerts'][number]['severity'] })),
    reviewChunks: [],
    rawText: '',
    weeks: raw.weeks.map((w) => ({ id: `semana-${w.number}`, ...w })),
    items: raw.items.map((item): PlanningItem => ({
      id: `big-jan27-s${item.weekNumber}-${item.sort}`,
      weekNumber: item.weekNumber,
      kind: item.kind as PlanningItem['kind'],
      format: item.format,
      code: item.code,
      title: item.title,
      approach: item.approach,
      points: [...item.points],
      slides: item.slides.map((s) => ({ ...s })),
      scenes: item.scenes.map((s) => ({ ...s })),
      sequence: [...item.sequence],
      captureNotes: item.captureNotes,
      direction: item.direction,
      reference: item.reference,
      priorityLabel: item.priorityLabel,
      priorityRank: item.priorityRank,
      substitutable: item.substitutable,
      status: item.status as PlanningItem['status'],
      notes: item.notes,
      pendingDetail: item.pendingDetail,
      sort: item.sort,
      checklist: defaultChecklist(item.kind as PlanningItem['kind']),
      captureChecklist: item.kind === 'reel' ? defaultCaptureChecklist() : [],
      generatedPostId: null,
      generatedScriptId: null,
    })),
  };
}
