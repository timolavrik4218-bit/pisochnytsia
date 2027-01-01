; Доповнення до встановлювача electron-builder.

; Готових українських написів для цих двох місць немає.
!macro customHeader
  !pragma warning disable 6030
  LangString installing 1058 "Гра встановлюється. Зачекай трохи…"
  LangString areYouSureToUninstall 1058 "Видалити «Пісочницю»?$\r$\nЗбереження й налаштування залишаться."
!macroend

; electron-builder лишає на диску копію встановлювача для автооновлень. Гра сама не оновлюється, тож копія зайва.
!macro customInstall
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $R0
  RMDir "$R0"
!macroend
