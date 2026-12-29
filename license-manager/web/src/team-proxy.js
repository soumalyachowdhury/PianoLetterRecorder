// A stable address for the team portal. All application code and assets are
// served by the main admin Worker, so a normal release updates both addresses.
export default {fetch(request,env){return env.ADMIN_MANAGER.fetch(request);}};
