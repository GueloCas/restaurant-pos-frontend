/** Atributos del panel asociado a una pestaña de <Tabs id={id}>. */
// Sin tabIndex: los paneles ya tienen controles, y uno enfocable se queda con el foco al cerrar un cuadro o menú.
export function tabPanelProps(tabsId: string, value: string) {
  return { role: 'tabpanel' as const, id: `${tabsId}-panel-${value}`, 'aria-labelledby': `${tabsId}-tab-${value}` };
}
