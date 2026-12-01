!include "FileFunc.nsh"

!macro customInit
  SetShellVarContext current

  IfFileExists "$APPDATA\venta-repuestos\venta-repuestos.db" 0 skip_db_backup
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5
    Push $6

    CreateDirectory "C:\backups-db"
    ${GetTime} "" "L" $0 $1 $2 $3 $4 $5 $6

    CopyFiles /SILENT "$APPDATA\venta-repuestos\venta-repuestos.db" "C:\backups-db\venta-repuestos-pre-v${VERSION}-$2$1$0-$4$5$6.db"

    IfFileExists "$APPDATA\venta-repuestos\venta-repuestos.db-wal" 0 skip_db_wal
      CopyFiles /SILENT "$APPDATA\venta-repuestos\venta-repuestos.db-wal" "C:\backups-db\venta-repuestos-pre-v${VERSION}-$2$1$0-$4$5$6.db-wal"
    skip_db_wal:

    IfFileExists "$APPDATA\venta-repuestos\venta-repuestos.db-shm" 0 skip_db_shm
      CopyFiles /SILENT "$APPDATA\venta-repuestos\venta-repuestos.db-shm" "C:\backups-db\venta-repuestos-pre-v${VERSION}-$2$1$0-$4$5$6.db-shm"
    skip_db_shm:

    ClearErrors

    Pop $6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  skip_db_backup:
!macroend
