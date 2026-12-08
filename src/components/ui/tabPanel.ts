/** Atributos del panel asociado a una pestaña de <Tabs id={id}>. */
export function tabPanelProps(tabsId: string, value: string) {
  return { role: 'tabpanel' as const, id: `${tabsId}-panel-${value}`, 'aria-labelledby': `${tabsId}-tab-${value}`, tabIndex: 0 };
}
