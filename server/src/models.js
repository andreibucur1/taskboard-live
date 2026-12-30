import { DataTypes } from 'sequelize';

// Coloanele sunt TEXT, deci la citire SQLite întoarce textul brut. Îl transformăm înapoi în dată,
// ca API-ul să trimită același format și la creare, și la citire.
const timestamp = (field, options) => ({
  type: DataTypes.DATE,
  allowNull: false,
  ...options,
  get() {
    const value = this.getDataValue(field);
    return typeof value === 'string' ? new Date(value) : value;
  },
});

// Tabelele și constrângerile sunt create de migrări. Modelele doar le descriu pentru Sequelize.
export function defineModels(sequelize) {
  const options = { timestamps: false, underscored: true };

  const User = sequelize.define('User', {
    email: { type: DataTypes.STRING, allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false },
    passwordHash: { type: DataTypes.STRING, allowNull: false },
    createdAt: timestamp('createdAt', { defaultValue: DataTypes.NOW }),
  }, { ...options, tableName: 'users' });

  const Session = sequelize.define('Session', {
    tokenHash: { type: DataTypes.STRING, primaryKey: true },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    expiresAt: timestamp('expiresAt'),
  }, { ...options, tableName: 'sessions' });

  Session.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  const Project = sequelize.define('Project', {
    name: { type: DataTypes.STRING, allowNull: false },
    createdBy: { type: DataTypes.INTEGER, allowNull: false },
    createdAt: timestamp('createdAt', { defaultValue: DataTypes.NOW }),
  }, { ...options, tableName: 'projects' });

  const Membership = sequelize.define('Membership', {
    projectId: { type: DataTypes.INTEGER, primaryKey: true },
    userId: { type: DataTypes.INTEGER, primaryKey: true },
    role: { type: DataTypes.STRING, allowNull: false },
  }, { ...options, tableName: 'memberships' });

  const Board = sequelize.define('Board', {
    projectId: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING, allowNull: false },
  }, { ...options, tableName: 'boards' });

  const Column = sequelize.define('Column', {
    boardId: { type: DataTypes.INTEGER, primaryKey: true },
    status: { type: DataTypes.STRING, primaryKey: true },
    name: { type: DataTypes.STRING, allowNull: false },
    position: { type: DataTypes.INTEGER, allowNull: false },
  }, { ...options, tableName: 'columns' });

  const Task = sequelize.define('Task', {
    projectId: { type: DataTypes.INTEGER, allowNull: false },
    boardId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING, allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'todo' },
    assigneeId: DataTypes.INTEGER,
    createdBy: { type: DataTypes.INTEGER, allowNull: false },
    dueDate: DataTypes.DATEONLY,
    version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    createdAt: timestamp('createdAt', { defaultValue: DataTypes.NOW }),
    updatedAt: timestamp('updatedAt', { defaultValue: DataTypes.NOW }),
  }, { ...options, tableName: 'tasks' });

  const Event = sequelize.define('Event', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    projectId: { type: DataTypes.INTEGER, allowNull: false },
    taskId: DataTypes.INTEGER,
    actorId: { type: DataTypes.INTEGER, allowNull: false },
    type: { type: DataTypes.STRING, allowNull: false },
    payload: {
      type: DataTypes.JSON,
      allowNull: false,
      get() {
        const value = this.getDataValue('payload');
        return typeof value === 'string' ? JSON.parse(value) : value;
      },
    },
    createdAt: timestamp('createdAt', { defaultValue: DataTypes.NOW }),
  }, { ...options, tableName: 'events' });

  Membership.belongsTo(User, { foreignKey: 'userId', as: 'user' });
  Membership.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

  return { User, Session, Project, Membership, Board, Column, Task, Event };
}
