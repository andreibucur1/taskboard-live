import { DataTypes } from 'sequelize';

// Tabelele și constrângerile sunt create de migrări. Modelele doar le descriu pentru Sequelize.
export function defineModels(sequelize) {
  const options = { timestamps: false, underscored: true };

  const User = sequelize.define('User', {
    email: { type: DataTypes.STRING, allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false },
    passwordHash: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }, { ...options, tableName: 'users' });

  const Session = sequelize.define('Session', {
    tokenHash: { type: DataTypes.STRING, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
  }, { ...options, tableName: 'sessions' });

  Session.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  return { User, Session };
}
