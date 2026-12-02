"use strict";

(function ()
{
    globalThis.FlowPlatformManual = {
        name: "manual", canRunCore: false,
        pickSource:  FlowWeb.pickJson,
        pickJson:    FlowWeb.pickJson,
        loadDropped: FlowWeb.loadJsonFiles,
        reload:      FlowWeb.pickJson,
        saveFile:    FlowWeb.download,
        storage:     FlowWeb.storage
    };
})();
