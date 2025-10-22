import { User } from "./User.js";
import { Activity } from "./Activity.js";
import { Registration } from "./Registration.js";

User.hasMany(Registration, { foreignKey: "user_id", as: "registrations" });
Registration.belongsTo(User, { foreignKey: "user_id", as: "user" });

Activity.hasMany(Registration, { foreignKey: "activity_id", as: "registrations" });
Registration.belongsTo(Activity, { foreignKey: "activity_id", as: "activity" });
export { User, Activity, Registration };