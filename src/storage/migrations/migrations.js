import m0000 from './20261109153240_init/migration.sql';
import m0001 from './20261116222426_remove-testing-paid/migration.sql';
import m0002 from './20261122022503_cloud-videos/migration.sql';
import m0003 from './20261123165257_effort-leave-reason/migration.sql';
import m0004 from './20261124055945_challenge-origin/migration.sql';

  export default {
    migrations: {
      "20261109153240_init": m0000,
"20261116222426_remove-testing-paid": m0001,
"20261122022503_cloud-videos": m0002,
"20261123165257_effort-leave-reason": m0003,
"20261124055945_challenge-origin": m0004
}
  }
  