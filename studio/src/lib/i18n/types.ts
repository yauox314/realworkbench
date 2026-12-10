export type Locale = "en" | "ko";

export interface Dictionary {
  brand: {
    name: string;
    subtitle: string;
    networkLabel: string;
  };
  header: {
    settings: string;
    connectWallet: string;
    connecting: string;
    walletConnected: string;
    disconnect: string;
    noAdenaTitle: string;
    languageLabel: string;
    newApp: string;
    openDevTools: string;
  };
  home: {
    badge: string;
    headline: string;
    subheadline: string;
    inputPlaceholder: string;
    buildButton: string;
    orTryStarter: string;
    openExample: string;
    examples: {
      id: string;
      kind: "prompt" | "template" | "inspect";
      title: string;
      description: string;
      prompt?: string;
      templateSlug?: string;
    }[];
  };
  agent: {
    title: string;
    modePlan: string;
    modeBuild: string;
    modePlanHint: string;
    modeBuildHint: string;
    inputPlaceholder: string;
    send: string;
    stop: string;
    clearChat: string;
    quickStartsTitle: string;
    quickStarts: {
      label: string;
      prompt: string;
    }[];
    applyFiles: string;
    filesApplied: string;
    toolRunning: string;
    toolDone: string;
    toolLabels: Record<string, string>;
    demoNotice: string;
    byokActive: string;
    errorPrefix: string;
  };
  tabs: {
    preview: string;
    editor: string;
    inspect: string;
    tracer: string;
    registry: string;
    devTools: string;
  };
  workspace: {
    verifiedCount: string;
    verifyingBadge: string;
    launchApp: string;
    verifyButton: string;
  };
  editor: {
    filesHeader: string;
    newFile: string;
    modulePathLabel: string;
    runVerify: string;
    verifying: string;
    downloadZip: string;
    deployOnyx: string;
    loadTemplate: string;
    staticLintTitle: string;
    staticLintClean: string;
    runnerResultTitle: string;
    runnerPassBadge: string;
    runnerFailBadge: string;
    runnerFallbackBadge: string;
    testsSummary: string;
    noTestRunYet: string;
  };
  preview: {
    title: string;
    subpathLabel: string;
    subpathToggle: string;
    renderButton: string;
    rendering: string;
    emptyHint: string;
    sourceNote: string;
  };
  inspect: {
    title: string;
    subtitle: string;
    realmPathLabel: string;
    realmPathPlaceholder: string;
    inspectButton: string;
    inspecting: string;
    pkgStatusLabel: string;
    inertWarning: string;
    activeStatus: string;
    functionsTitle: string;
    noFunctions: string;
    callViaAdena: string;
    calling: string;
    sendUgnotLabel: string;
    renderTabTitle: string;
    txSuccess: string;
    txError: string;
  };
  tracer: {
    title: string;
    subtitle: string;
    clear: string;
    empty: string;
    methodCol: string;
    targetCol: string;
    statusCol: string;
    latencyCol: string;
    payloadLabel: string;
  };
  registry: {
    title: string;
    subtitle: string;
    refresh: string;
    loading: string;
    liveBadge: string;
    fallbackBadge: string;
    blueprintsTitle: string;
    receiptsTitle: string;
    loadIntoStudio: string;
    inspectRealm: string;
    emptyReceipts: string;
    statsBlueprints: string;
    statsReceipts: string;
    statsVerified: string;
    statsInert: string;
  };
  modals: {
    settingsTitle: string;
    settingsDesc: string;
    providerLabel: string;
    modelLabel: string;
    apiKeyLabel: string;
    apiKeyPlaceholder: string;
    apiKeyHint: string;
    clearKey: string;
    saveSettings: string;
    close: string;
    deployTitle: string;
    deployDesc: string;
    creatorLabel: string;
    targetPathLabel: string;
    depositLabel: string;
    depositHint: string;
    deployButton: string;
    deploying: string;
    checkingInert: string;
    deploySuccess: string;
    inertDetected: string;
    recordReceiptButton: string;
    recordingReceipt: string;
    receiptRecorded: string;
    openGnoweb: string;
  };
}
